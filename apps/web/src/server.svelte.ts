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
import { messages_for_asset } from './history-route';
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
import { shell_html } from './shell';
import {
	create_agents_view,
	create_state_reader,
} from './state.svelte';
import {
	build_view,
	frame_document,
	template_error,
	view_hash_pattern,
	ViewBundles,
} from './views';
import {
	max_body,
	parse_action,
	type Action,
	type WebTheme,
} from './wire';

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

const base_headers = {
	'cache-control': 'no-store',
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'no-referrer',
	'cross-origin-resource-policy': 'same-origin',
	'content-security-policy':
		"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function respond(
	body: BodyInit | null,
	status: number,
	type: string,
	extra: Record<string, string> = {},
) {
	return new Response(body, {
		status,
		headers: { ...base_headers, 'content-type': type, ...extra },
	});
}

const text = (message: string, status: number) =>
	respond(message + '\n', status, 'text/plain; charset=utf-8');

const json = (value: unknown, status = 200) =>
	respond(JSON.stringify(value), status, 'application/json');

async function read_action(req: Request) {
	const type = (req.headers.get('content-type') ?? '')
		.split(';')[0]
		.trim()
		.toLowerCase();

	if (type !== 'application/json')
		return text('Content-Type must be application/json.', 415);

	if (Number(req.headers.get('content-length') ?? 0) > max_body)
		return text('Body too large.', 413);

	try {
		const raw = await req.text();

		if (raw.length > max_body) return text('Body too large.', 413);
		const parsed = parse_action(JSON.parse(raw));

		return parsed.ok ? parsed.action : text(parsed.error, 400);
	} catch {
		return text('Body must be JSON.', 400);
	}
}

// Returns the refusal, or nothing once the setting is saved.
async function set_approval(
	chat: Conversation,
	settings: WebOptions['settings'],
	action: Extract<Action, { action: 'set_approval' }>,
) {
	if (!settings.set_approval)
		return text('Settings unavailable.', 409);

	try {
		await settings.set_approval(action.key, action.value);
	} catch (error) {
		return text(
			error instanceof Error ? error.message : 'Not accepted.',
			409,
		);
	}

	if (
		action.key === 'edit_mode' &&
		(action.value === 'auto' || action.value === 'ask')
	)
		chat.mode = action.value;
}

function hide_saved_agent(
	port: ReturnType<typeof agents_of>,
	id: string,
	viewing: string | undefined,
	close: () => void,
) {
	const viewed = viewing && port?.agent(viewing)?.saved_id;

	if (!port?.hide?.(id))
		return text('Only visible ended agents can be hidden.', 409);

	if (viewed === id) close();

	return json({ ok: true });
}

async function view_response(
	bundles: ViewBundles,
	hash: string,
	kind: string,
	template: NonNullable<ReturnType<typeof find_template>>,
) {
	// Never trust that a stored template was checked.
	const invalid = template_error(template);

	if (invalid) return text(invalid.slice(0, 300), 422);
	let bundle: string;

	try {
		bundle = await bundles.get(hash, template);
	} catch (error) {
		return text(
			(error instanceof Error ? error.message : 'View build failed.')
				.split('\n')[0]
				.slice(0, 300),
			422,
		);
	}

	if (kind === 'js') return respond(bundle, 200, 'text/javascript');
	const frame = frame_document(bundle);

	return respond(frame.html, 200, 'text/html; charset=utf-8', {
		'content-security-policy': frame.csp,
	});
}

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

		if (action.action === 'agent_view') {
			viewing = name;

			return json({ ok: true });
		}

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
			case 'unqueue': {
				const routed =
					action.action === 'send'
						? send_route(chat, action)
						: unqueue_route(chat, action);

				return respond(routed.body, routed.status, routed.type);
			}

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

	const asset_messages = (url: URL) =>
		messages_for_asset(services, url, chat);

	async function view_asset(url: URL) {
		const match = /^\/views\/([0-9a-f]{64})\.(js|html)$/.exec(
			url.pathname,
		);

		if (!match || !view_hash_pattern.test(match[1]))
			return text('Not found.', 404);

		const template = find_template(
			() => asset_messages(url),
			match[1],
		);

		if (template === undefined)
			return text('No such view in this conversation.', 404);

		return view_response(bundles, match[1], match[2], template);
	}

	// ---- images ----
	// Only images in the conversation are served, found by the hash of
	// their data, with the type their bytes were checked to have.
	function image_asset(url: URL) {
		const match = /^\/images\/([0-9a-f]{64})$/.exec(url.pathname);

		if (!match) return text('Not found.', 404);

		const image = find_image(
			() => asset_messages(url),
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
						return image_asset(url);

					if (url.pathname.startsWith('/views/'))
						return view_asset(url);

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
