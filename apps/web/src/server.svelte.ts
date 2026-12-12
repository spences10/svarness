// The browser twin's server. It runs inside the terminal process, which stays
// the single source of truth: the page only mirrors the conversation and
// calls the same methods the terminal does. Keep this free of DOM imports.
import type { Conversation } from '@svarness/core';
import {
	coordinator_only_text,
	no_live_widget_text,
} from '@svarness/view';
import { create_access } from './access.ts';
import { build_client, stylesheet } from './build.ts';
import { find_image, find_template } from './conversation-assets.ts';
import { EventStreams } from './events.svelte.ts';
import { listen, type Upgrade } from './node-http.ts';
import {
	agents_of,
	extension_route,
	max_frame,
	type WebExtension,
} from './routes/extension.ts';
import {
	api_paths,
	api_route,
	send_route,
	unqueue_route,
	type WebServices,
} from './routes/index.ts';
import {
	agent_action,
	command_action,
	hide_saved_agent,
	json,
	read_action,
	respond,
	resume_saved_session,
	route_response,
	settings_response,
	text,
	undo_response,
	view_response,
} from './server-http.ts';
import { shell_html } from './shell.ts';
import {
	create_agents_view,
	create_state_reader,
} from './state.svelte.ts';
import {
	build_view,
	view_hash_pattern,
	ViewBundles,
} from './views.ts';
import type { CommandOutcome, WireCommand } from './wire/index.ts';

export type { UsageSummary, WebTheme } from './wire/index.ts';

export type { WebExtension } from './routes/extension.ts';

export type WebOptions = {
	conversation: Conversation;
	services: WebServices;
	settings: Parameters<typeof create_state_reader>[1];
	// Extensions' parts in the page, under /ext/<id>/.
	extensions?: readonly WebExtension[];
	// The slash commands the page may run, and how to run one in the
	// terminal's process. Absent: the page has none.
	commands?: {
		list(viewing?: boolean): WireCommand[];
		// Why a line that names no listed command is refused.
		refusal?(line: string): string;
		// A command that is refused or fails throws, with the sentence to show.
		run(text: string, before?: number): Promise<CommandOutcome>;
		// Applies the row `id` of the picker `pick`, which a command opened;
		// a choice that is refused or fails throws, with the sentence to show.
		pick(pick: string, id: string): Promise<CommandOutcome>;
	};
	// Tests only: replaces the view bundler.
	build_view?: (template: string) => Promise<string>;
};

export async function start_web({
	conversation: chat,
	services,
	settings,
	extensions = [],
	commands,
	build_view: builder = build_view,
}: WebOptions): Promise<{ url: string; stop(): void }> {
	const access = create_access();
	let stopped = false;

	// The agent whose conversation the page shows; the coordinator's when absent.
	let viewing = $state<string>();

	const team = () =>
		agents_of(extensions, () => services.ended_agents?.() ?? []);

	const agents = create_agents_view(team, () => viewing);

	const { read_state, image_hash } = create_state_reader(
		chat,
		settings,
		services,
		agents,
		(viewing) => commands?.list(viewing) ?? [],
	);

	const sse = new EventStreams(read_state);

	// ---- actions ----
	const select = (name?: string) => (viewing = name);

	async function act(req: Request) {
		const action = await read_action(req);

		if (action instanceof Response) return action;

		if (action.action === 'agent_hide')
			return hide_saved_agent(team(), action.id, viewing, select);

		if (action.action === 'resume')
			return resume_saved_session(services, action.id, select);

		if (
			action.action === 'agent_view' ||
			action.action === 'agent_stop' ||
			(action.action === 'send' && action.agent)
		)
			return agent_action(team(), action, select);

		if (action.action === 'refresh_approvals') {
			settings.policy_changed?.();

			return json({ ok: true });
		}

		if (
			action.action === 'set_activity' ||
			action.action === 'set_approval'
		)
			return settings_response(settings, action);

		// The remaining actions all target the coordinator. /agents is
		// handled by the page itself and reaches us as agent_view or resume.
		if (agents.viewed()) return text(coordinator_only_text, 409);

		switch (action.action) {
			case 'stop':
				chat.stop();

				return json({ ok: true });
			case 'pin':
			case 'unwatch':
				if (!chat[action.action](action.id))
					return text(no_live_widget_text(action.id), 409);

				return json({ ok: true });
			case 'send':
				team()?.user_sent();

				return route_response(send_route(chat, action));
			case 'unqueue':
				return route_response(unqueue_route(chat, action));

			case 'command':
			case 'pick':
				return command_action(commands, action);
			case 'undo':
				return undo_response(chat);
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
	let port: number | undefined;

	async function route(req: Request, upgrade: Upgrade) {
		const checked = access.check(req, port);

		if ('refused' in checked)
			return text(checked.refused, checked.status);
		const { url, host, from_query } = checked;

		if (req.method === 'POST') {
			if (url.pathname !== '/action') return text('Not found.', 404);
			const origin = req.headers.get('origin');

			if (origin && origin !== `http://${host}`)
				return text('Forbidden origin.', 403);

			return act(req);
		}

		if (req.method !== 'GET') return text('Method not allowed.', 405);

		if (api_paths.includes(url.pathname)) {
			const { status, type, body } = await api_route(services, url);

			return respond(body, status, type);
		}

		switch (url.pathname) {
			case '/':
				return respond(shell_html, 200, 'text/html; charset=utf-8', {
					...(from_query && {
						'set-cookie': access.cookie,
					}),
				});
			case '/app.js':
			case '/app.css':
				return asset(url.pathname);
			case '/events':
				return respond(sse.open(req), 200, 'text/event-stream', {
					connection: 'keep-alive',
					'x-accel-buffering': 'no',
				});
			default:
				{
					const ext = extension_route(extensions, req, url, upgrade);

					if (ext === 'upgraded') return undefined;

					if (ext) return respond(ext.body, ext.status, ext.type);
				}

				if (url.pathname.startsWith('/images/'))
					return image_asset(url.pathname);

				if (url.pathname.startsWith('/views/'))
					return view_asset(url.pathname);

				return text('Not found.', 404);
		}
	}

	const server = await listen(route, {
		hostname: '127.0.0.1',
		max_frame,
	});

	port = server.port;

	return {
		url: `http://127.0.0.1:${port}/?token=${access.token}`,
		stop() {
			if (stopped) return;
			stopped = true;
			sse.stop();
			void server.stop();
		},
	};
}
