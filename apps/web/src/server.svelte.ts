// The browser twin's server. It runs inside the terminal process, which stays
// the single source of truth: the page only mirrors the conversation and
// calls the same methods the terminal does. Keep this free of DOM imports.
import {
	check_image,
	type Conversation,
	type FileChange,
	type ImageAttachment,
} from '@svarness/core';
import { diff_lines } from '@svarness/view/diff';
import { validate_template } from '@svarness/views';
import {
	createHash,
	randomBytes,
	timingSafeEqual,
} from 'node:crypto';
import { untrack } from 'svelte';
import { build_client, stylesheet } from './build';
import {
	build_view,
	frame_document,
	view_hash,
	view_hash_pattern,
	ViewBundles,
} from './views';
import {
	parse_action,
	type UsageSummary,
	type WebTheme,
	type WireChange,
	type WireMessage,
	type WireScalars,
} from './wire';

export type { UsageSummary, WebTheme } from './wire';

export type WebOptions = {
	conversation: Conversation;
	services: {
		usage(scope: 'session' | 'workspace'): UsageSummary;
	};
	// Only the fields the page follows.
	settings: { readonly theme: string; readonly check: string };
	themes: readonly WebTheme[];
	// Tests only: replaces the view bundler.
	build_view?: (template: string) => Promise<string>;
};

const throttle_ms = 50;
const keepalive_ms = 15_000;

// Room for max_images base64 images at the size limit, plus the text.
const max_body = 30_000_000;
const cookie_name = 'svarness_web';

const shell_html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>svarness</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32' role='img' aria-label='svarness'%3E%3Ctitle%3Esvarness%3C/title%3E%3Crect x='0.5' y='0.5' width='31' height='31' rx='6.08' fill='%2319103a' stroke='%239d4dff' stroke-width='1'/%3E%3Cpath d='M10.659839999999999 21.555200000000003Q9.44128 21.555200000000003 8.52736 21.16992Q7.61344 20.78464 7.10272 20.10368Q6.592 19.42272 6.592 18.5088H9.22624Q9.22624 19.01056 9.60256 19.26144Q9.97888 19.512320000000003 10.659839999999999 19.512320000000003H11.44832Q12.18304 19.512320000000003 12.58624 19.26144Q12.98944 19.01056 12.98944 18.54464Q12.98944 18.09664 12.666879999999999 17.89056Q12.34432 17.68448 11.681280000000001 17.6128L9.42336 17.344Q8.1152 17.18272 7.41632 16.367359999999998Q6.71744 15.552 6.71744 14.33344Q6.71744 11.3408 10.55232 11.3408H11.39456Q13.20448 11.3408 14.27968 12.12928Q15.354880000000001 12.91776 15.354880000000001 14.24384H12.72064Q12.72064 13.81376 12.3712 13.5808Q12.02176 13.34784 11.39456 13.34784H10.55232Q9.92512 13.34784 9.60256 13.5808Q9.280000000000001 13.81376 9.280000000000001 14.22592Q9.280000000000001 14.63808 9.5936 14.78144Q9.9072 14.924800000000001 10.480640000000001 14.996480000000002L12.63104 15.26528Q14.08256 15.44448 14.81728 16.28672Q15.552000000000001 17.12896 15.552000000000001 18.5088Q15.552000000000001 19.960320000000003 14.512640000000001 20.757760000000005Q13.47328 21.555200000000003 11.44832 21.555200000000003Z' fill='%23ff00cc'/%3E%3Cpath d='M16.6272 24.332800000000002V21.824H25.2288V24.332800000000002Z' fill='%23ccff00'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/app.css">
<script type="module" src="/app.js"></script>
</head>
<body>
<div id="app"></div>
</body>
</html>
`;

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

function cookie_value(header: string | null, name: string) {
	for (const part of (header ?? '').split(';')) {
		const [key, ...rest] = part.trim().split('=');

		if (key === name) return rest.join('=');
	}

	return null;
}

export function start_web({
	conversation: chat,
	services,
	settings,
	themes,
	build_view: builder = build_view,
}: WebOptions): { url: string; stop(): void } {
	const token = randomBytes(32).toString('hex');

	const same = (given: string | null | undefined) =>
		!!given &&
		given.length === token.length &&
		timingSafeEqual(Buffer.from(given), Buffer.from(token));

	// ---- state -> wire ----
	const diffs = new Map<string, string[]>();

	function diff_of(change: FileChange) {
		const key = String(
			Bun.hash(
				`${change.before === null ? 'new' : 'old'}\0${change.before ?? ''}\0${change.after}`,
			),
		);

		let lines = diffs.get(key);

		if (!lines) {
			lines = diff_lines(change.before ?? '', change.after);

			if (diffs.size > 64) diffs.delete(diffs.keys().next().value!);
			diffs.set(key, lines);
		}

		return lines;
	}

	// SHA-256 of an image's data, remembered per data string so a streaming
	// reply does not rehash every image on each update.
	const hashes = new Map<string, string>();

	function image_hash(image: ImageAttachment) {
		if (image.omitted || !image.data) return undefined;
		let hash = hashes.get(image.data);

		if (!hash) {
			hash = createHash('sha256').update(image.data).digest('hex');

			if (hashes.size > 64)
				hashes.delete(hashes.keys().next().value!);
			hashes.set(image.data, hash);
		}

		return hash;
	}

	const wire_change = (change: FileChange): WireChange => ({
		path: change.path,
		status: change.status,
		error: change.error,
		omitted: change.omitted,
		created: change.before === null,
		diff: change.omitted ? [] : diff_of(change),
	});

	function read_state() {
		const messages: WireMessage[] = $state
			.snapshot(chat.messages)
			.map((m) => ({
				role: m.role,
				text: m.text,
				images: m.images?.map((image) => ({
					name: image.name,
					bytes: image.bytes,
					hash: image_hash(image),
				})),
				changes: m.changes?.map(wire_change),
				check: m.check,
				thinking: m.thinking,
				widgets: m.widgets,
				views: m.views?.map((v) => ({
					name: v.name,
					hash: view_hash(v.template),
					data: v.data,
					error: v.error,
				})),
			}));

		const pending = chat.pending;

		const scalars: WireScalars = {
			phase: chat.phase,
			activity: chat.activity ?? null,
			error: chat.error ?? null,
			mode: chat.mode,
			pending: pending
				? { ...wire_change(pending), after: pending.after }
				: null,
			widgets: chat.widgets.map((w) => ({
				id: w.id,
				source: w.source,
				args: { ...w.args },
				value: w.value,
				updated_at: w.updated_at,
				live: w.live,
				pinned: w.pinned,
			})),
			theme:
				themes.find((t) => t.name === settings.theme) ?? themes[0],
			check: settings.check,
		};

		return { messages, scalars };
	}

	type State = ReturnType<typeof read_state>;

	// ---- SSE clients ----
	const encoder = new TextEncoder();

	type Client = {
		controller: ReadableStreamDefaultController<Uint8Array>;
		sent: string[];
		scalars: string;
	};

	const clients = new Set<Client>();
	let stop_watching: (() => void) | undefined;
	let keepalive: ReturnType<typeof setInterval> | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let last_flush = 0;
	let latest: State | undefined;
	let stopped = false;

	function emit(client: Client, event: string, data: string) {
		try {
			client.controller.enqueue(
				encoder.encode(`event: ${event}\ndata: ${data}\n\n`),
			);
		} catch {
			drop(client);
		}
	}

	function flush(state: State) {
		const serial = state.messages.map((m) => JSON.stringify(m));
		const scalars = JSON.stringify(state.scalars);

		for (const client of clients) {
			if (serial.length < client.sent.length)
				emit(
					client,
					'snapshot',
					`{"messages":[${serial.join(',')}],${scalars.slice(1)}`,
				);
			else {
				const changed: string[] = [];
				serial.forEach((message, index) => {
					if (client.sent[index] !== message)
						changed.push(`{"index":${index},"message":${message}}`);
				});

				if (!changed.length && client.scalars === scalars) continue;
				emit(
					client,
					'update',
					`{"count":${serial.length},"changes":[${changed.join(',')}],"state":${scalars}}`,
				);
			}

			client.sent = serial;
			client.scalars = scalars;
		}
	}

	// At most one send per throttle_ms; the newest state wins.
	function schedule(state: State) {
		latest = state;

		if (timer || stopped) return;
		const wait = Math.max(0, last_flush + throttle_ms - Date.now());
		timer = setTimeout(() => {
			timer = undefined;
			last_flush = Date.now();

			if (latest) flush(latest);
		}, wait);
	}

	function start_watching() {
		stop_watching = $effect.root(() => {
			$effect(() => {
				const state = read_state();
				untrack(() => schedule(state));
			});
		});
		keepalive = setInterval(() => {
			for (const client of clients) {
				try {
					client.controller.enqueue(encoder.encode(': ping\n\n'));
				} catch {
					drop(client);
				}
			}
		}, keepalive_ms);
		keepalive.unref?.();
	}

	function stop_idle() {
		stop_watching?.();
		stop_watching = undefined;
		clearInterval(keepalive);
		keepalive = undefined;
		clearTimeout(timer);
		timer = undefined;
		latest = undefined;
	}

	function drop(client: Client) {
		if (!clients.delete(client)) return;

		try {
			client.controller.close();
		} catch {
			/* already closed */
		}

		if (!clients.size) stop_idle();
	}

	function events(req: Request) {
		let client: Client;

		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				const state = untrack(read_state);
				const serial = state.messages.map((m) => JSON.stringify(m));
				const scalars = JSON.stringify(state.scalars);
				client = { controller, sent: serial, scalars };
				clients.add(client);
				emit(
					client,
					'snapshot',
					`{"messages":[${serial.join(',')}],${scalars.slice(1)}`,
				);

				if (!stop_watching) start_watching();
			},
			cancel() {
				drop(client);
			},
		});

		req.signal.addEventListener('abort', () => drop(client));

		return respond(stream, 200, 'text/event-stream', {
			connection: 'keep-alive',
			'x-accel-buffering': 'no',
		});
	}

	// ---- actions ----
	async function act(req: Request) {
		const type = (req.headers.get('content-type') ?? '')
			.split(';')[0]
			.trim()
			.toLowerCase();

		if (type !== 'application/json')
			return text('Content-Type must be application/json.', 415);
		const length = Number(req.headers.get('content-length') ?? 0);

		if (length > max_body) return text('Body too large.', 413);
		let body: unknown;

		try {
			const raw = await req.text();

			if (raw.length > max_body) return text('Body too large.', 413);
			body = JSON.parse(raw);
		} catch {
			return text('Body must be JSON.', 400);
		}

		const parsed = parse_action(body);

		if (!parsed.ok) return text(parsed.error, 400);
		const { action } = parsed;

		switch (action.action) {
			case 'send': {
				if (chat.phase !== 'idle')
					return text('A turn is already running.', 409);
				const images: ImageAttachment[] = [];

				for (const upload of action.images ?? []) {
					const checked = check_image(upload);

					if (!checked.ok) return text(checked.error, 400);
					images.push(checked.image);
				}

				chat.send(action.text, images).catch(() => {});

				return json({ ok: true }, 202);
			}

			case 'stop':
				chat.stop();

				return json({ ok: true });
			case 'unwatch':
				if (!chat.unwatch(action.id))
					return text(`No live widget ${action.id}.`, 409);

				return json({ ok: true });
			case 'toggle_mode':
				chat.toggle_mode();

				return json({ ok: true, mode: chat.mode });
			case 'approve':
			case 'approve_all':
			case 'decline':
				if (!chat.pending)
					return text('No change is waiting for review.', 409);

				if (action.action === 'approve') chat.approve(action.after);
				else if (action.action === 'approve_all')
					chat.approve_all(action.after);
				else chat.decline();

				return json({ ok: true });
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

	function find_template(hash: string) {
		for (const message of untrack(() => chat.messages))
			for (const view of message.views ?? [])
				if (!view.error && view_hash(view.template) === hash)
					return view.template;

		return undefined;
	}

	async function view_asset(path: string) {
		const match = /^\/views\/([0-9a-f]{64})\.(js|html)$/.exec(path);

		if (!match || !view_hash_pattern.test(match[1]))
			return text('Not found.', 404);
		const template = find_template(match[1]);

		if (template === undefined)
			return text('No such view in this conversation.', 404);
		// Never trust that a stored template was checked.
		const checked = validate_template(template);

		if (!checked.ok)
			return text(
				`Invalid view template: ${checked.errors[0]}`.slice(0, 300),
				422,
			);
		let bundle: string;

		try {
			bundle = await bundles.get(match[1], template);
		} catch (error) {
			return text(
				(error instanceof Error
					? error.message
					: 'View build failed.'
				)
					.split('\n')[0]
					.slice(0, 300),
				422,
			);
		}

		if (match[2] === 'js')
			return respond(bundle, 200, 'text/javascript');
		const frame = frame_document(bundle);

		return respond(frame.html, 200, 'text/html; charset=utf-8', {
			'content-security-policy': frame.csp,
		});
	}

	// ---- images ----
	// Only images in the conversation are served, found by the hash of
	// their data, with the type their bytes were checked to have.
	function image_asset(path: string) {
		const match = /^\/images\/([0-9a-f]{64})$/.exec(path);

		if (!match) return text('Not found.', 404);

		for (const message of untrack(() => chat.messages))
			for (const image of message.images ?? [])
				if (image_hash(image) === match[1])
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
	const server = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(req, srv) {
			// DNS rebinding: a page on another name resolving to 127.0.0.1
			// still sends its own Host.
			const host = req.headers.get('host')?.toLowerCase();

			if (
				host !== `127.0.0.1:${server.port}` &&
				host !== `localhost:${server.port}`
			)
				return text('Forbidden host.', 403);
			const url = new URL(req.url);
			const query = url.searchParams.get('token');
			const from_query = req.method === 'GET' && same(query);

			if (
				!from_query &&
				!same(cookie_value(req.headers.get('cookie'), cookie_name)) &&
				!same(req.headers.get('x-svarness-token'))
			)
				return text('Unauthorized.', 401);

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

			switch (url.pathname) {
				case '/':
					return respond(
						shell_html,
						200,
						'text/html; charset=utf-8',
						{
							...(from_query && {
								'set-cookie': `${cookie_name}=${token}; HttpOnly; SameSite=Strict; Path=/`,
							}),
						},
					);
				case '/app.js':
				case '/app.css':
					return asset(url.pathname);
				case '/events':
					srv.timeout(req, 0);

					return events(req);
				case '/api/usage': {
					const scope = url.searchParams.get('scope') ?? 'session';

					if (scope !== 'session' && scope !== 'workspace')
						return text('scope must be session or workspace.', 400);

					try {
						return json(services.usage(scope));
					} catch {
						return text('Usage is not available.', 503);
					}
				}

				default:
					if (url.pathname.startsWith('/images/'))
						return image_asset(url.pathname);

					if (url.pathname.startsWith('/views/'))
						return view_asset(url.pathname);

					return text('Not found.', 404);
			}
		},
	});

	return {
		url: `http://127.0.0.1:${server.port}/?token=${token}`,
		stop() {
			if (stopped) return;
			stopped = true;

			for (const client of clients) drop(client);
			stop_idle();
			void server.stop(true);
		},
	};
}
