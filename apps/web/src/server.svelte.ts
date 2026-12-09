// The browser twin's server. It runs inside the terminal process, which stays
// the single source of truth: the page only mirrors the conversation and
// calls the same methods the terminal does. Keep this free of DOM imports.
import type { Conversation } from '@svarness/core';
import {
	agent_unknown_text,
	no_live_widget_text,
} from '@svarness/view';
import { create_access } from './access';
import { build_client, stylesheet } from './build';
import { find_image, find_template } from './conversation-assets';
import { EventStreams } from './events.svelte';
import {
	agents_of,
	extension_route,
	extension_sockets,
	type SocketData,
	type WebExtension,
} from './extension-routes';
import {
	api_paths,
	api_route,
	review_route,
	send_route,
	unqueue_route,
	type WebServices,
} from './routes';
import {
	hide_saved_agent,
	view_agent,
	resume_saved_session,
	json,
	respond,
	route_response,
	set_approval,
	text,
	view_response,
	read_action,
} from './server-http';
import { shell_html } from './shell';
import {
	create_agents_view,
	create_state_reader,
} from './state.svelte';
import { build_view, view_hash_pattern, ViewBundles } from './views';
import type { Action, WebTheme } from './wire';

export type { UsageSummary, WebTheme } from './wire';

export type { WebExtension } from './extension-routes';

export type WebOptions = {
	conversation: Conversation;
	services: WebServices;
	settings: Parameters<typeof create_state_reader>[1];
	themes: readonly WebTheme[];
	// Extensions' parts in the page, under /ext/<id>/.
	extensions?: readonly WebExtension[];
	// Tests only: replaces the view bundler.
	build_view?: (template: string) => Promise<string>;
};

export function start_web({
	conversation: chat,
	services,
	settings,
	themes,
	extensions = [],
	build_view: builder = build_view,
}: WebOptions): { url: string; stop(): void } {
	const access = create_access();
	let stopped = false;

	// The agent whose conversation the page shows; the coordinator's when absent.
	let viewing = $state<string>();

	const team = () =>
		agents_of(extensions, () => services.ended_agents?.() ?? []);

	const { read_state, image_hash } = create_state_reader(
		chat,
		settings,
		themes,
		services,
		create_agents_view(team, () => viewing),
	);

	const sse = new EventStreams(read_state);

	// ---- actions ----
	// Opening an agent, stopping it, and sending to it.
	function act_agent(
		action: Extract<
			Action,
			{ action: 'agent_view' | 'agent_stop' | 'send' }
		>,
	) {
		const name =
			action.action === 'send' ? action.agent : action.name;

		if (action.action === 'agent_view' && !name) {
			viewing = undefined;

			return json({ ok: true });
		}

		if (!name || !team()?.agent(name))
			return text(agent_unknown_text(name ?? ''), 404);

		if (action.action === 'agent_view')
			return view_agent(team(), name, (open) => (viewing = open));

		if (action.action === 'send' && action.images?.length)
			return text('Agents take text only.', 400);

		try {
			if (action.action === 'send') team()?.send(name, action.text);
			else team()?.stop(name);
		} catch (error) {
			return text(
				error instanceof Error ? error.message : 'Not accepted.',
				409,
			);
		}

		return action.action === 'send'
			? json({ ok: true, queued: false }, 202)
			: json({ ok: true });
	}

	async function act(req: Request) {
		const action = await read_action(req);

		if (action instanceof Response) return action;

		if (action.action === 'agent_hide')
			return hide_saved_agent(
				team(),
				action.id,
				viewing,
				() => (viewing = undefined),
			);

		if (action.action === 'resume')
			return resume_saved_session(
				services,
				action.id,
				() => (viewing = undefined),
			);

		if (
			action.action === 'agent_view' ||
			action.action === 'agent_stop' ||
			(action.action === 'send' && action.agent)
		)
			return act_agent(action);

		if (action.action === 'send') team()?.user_sent();

		switch (action.action) {
			case 'stop':
			case 'continue':
				chat[action.action === 'stop' ? 'stop' : 'continue_turn']();

				return json({ ok: true });
			case 'pin':
			case 'unwatch':
				if (!chat[action.action](action.id))
					return text(no_live_widget_text(action.id), 409);

				return json({ ok: true });
			case 'send':
				return route_response(send_route(chat, action));
			case 'unqueue':
				return route_response(unqueue_route(chat, action));
			case 'refresh_approvals':
				settings.policy_changed?.();

				return json({ ok: true });

			case 'set_approval': {
				const refused = await set_approval(chat, settings, action);

				if (refused) return refused;

				if (action.key === 'review_outside') viewing = undefined;

				return json({ ok: true });
			}

			case 'toggle_mode':
				chat.toggle_mode();

				return json({ ok: true, mode: chat.mode });
			case 'merge':
			case 'keep':
			case 'discard':
			case 'approve':
			case 'approve_all':
			case 'decline': {
				const routed = review_route(
					chat,
					action,
					team()?.branch_review(viewing ?? ''),
				);

				return respond(routed.body, routed.status, routed.type);
			}

			case 'undo':
				try {
					return json({ ok: true, ...(await chat.undo()) });
				} catch (error) {
					return text(
						error instanceof Error ? error.message : 'Undo failed.',
						409,
					);
				}
		}
	}

	// ---- client bundle, built once ----
	let bundle: Promise<string> | undefined;

	async function asset(path: string) {
		if (path === '/app.css')
			return respond(await stylesheet(), 200, 'text/css');

		try {
			bundle ??= build_client();

			return respond(await bundle, 200, 'text/javascript');
		} catch (error) {
			bundle = undefined;

			return text(
				error instanceof Error ? error.message : 'Build failed.',
				500,
			);
		}
	}

	// ---- views ----
	// Only templates in the conversation are built, found by hash, and each
	// is validated again before it is compiled.
	const bundles = new ViewBundles(builder);

	async function view_asset(path: string) {
		const match = /^\/views\/([0-9a-f]{64})\.(js|html)$/.exec(path);

		if (!match || !view_hash_pattern.test(match[1]))
			return text('Not found.', 404);

		const template = find_template(() => chat.messages, match[1]);

		if (template === undefined)
			return text('No such view in this conversation.', 404);

		return view_response(bundles, match[1], match[2], template);
	}

	// ---- images ----
	// Only images in the conversation are served, found by the hash of
	// their data, with the type their bytes were checked to have.
	function image_asset(path: string) {
		const match = /^\/images\/([0-9a-f]{64})$/.exec(path);

		if (!match) return text('Not found.', 404);

		const image = find_image(
			() => chat.messages,
			image_hash,
			match[1],
		);

		if (image)
			return respond(
				Buffer.from(image.data, 'base64'),
				200,
				image.mime,
				{
					'cache-control': 'private, max-age=31536000, immutable',
				},
			);

		return text('No such image in this conversation.', 404);
	}

	// ---- server ----
	const server = Bun.serve<SocketData>({
		hostname: '127.0.0.1',
		port: 0,
		websocket: extension_sockets,
		async fetch(req, srv) {
			const checked = access.check(req, server.port);

			if ('refused' in checked)
				return text(checked.refused, checked.status);
			const { url, host, from_query } = checked;

			if (req.method === 'POST') {
				if (url.pathname !== '/action')
					return text('Not found.', 404);
				const origin = req.headers.get('origin');

				if (origin && origin !== `http://${host}`)
					return text('Forbidden origin.', 403);

				return act(req);
			}

			if (req.method !== 'GET')
				return text('Method not allowed.', 405);

			if (api_paths.includes(url.pathname)) {
				const { status, type, body } = await api_route(services, url);

				return respond(body, status, type);
			}

			switch (url.pathname) {
				case '/':
					return respond(
						shell_html,
						200,
						'text/html; charset=utf-8',
						{
							...(from_query && {
								'set-cookie': access.cookie,
							}),
						},
					);
				case '/app.js':
				case '/app.css':
					return asset(url.pathname);
				case '/events':
					srv.timeout(req, 0);

					return respond(sse.open(req), 200, 'text/event-stream', {
						connection: 'keep-alive',
						'x-accel-buffering': 'no',
					});
				default:
					{
						const ext = extension_route(extensions, req, url, srv);

						if (ext === 'upgraded') return undefined;

						if (ext) return respond(ext.body, ext.status, ext.type);
					}

					if (url.pathname.startsWith('/images/'))
						return image_asset(url.pathname);

					if (url.pathname.startsWith('/views/'))
						return view_asset(url.pathname);

					return text('Not found.', 404);
			}
		},
	});

	return {
		url: `http://127.0.0.1:${server.port}/?token=${access.token}`,
		stop() {
			if (stopped) return;
			stopped = true;
			sse.stop();
			void server.stop(true);
		},
	};
}
