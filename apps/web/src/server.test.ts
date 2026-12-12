import {
	Conversation,
	type ChangeRequest,
	type ChatModel,
	type CommandRunner,
	type ViewRunner,
	type WidgetSource,
} from '@svarness/core';
import { memory_writer } from '@svarness/core/test';
import { until } from '@svarness/test-support';
import { theme_vars, themes, type AgentsPort } from '@svarness/view';
import { component_source } from '@svarness/views';
import { rejects } from 'node:assert/strict';
import { request } from 'node:http';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { Session } from './client/store.svelte.ts';
import { start_web, type WebOptions } from './server.svelte.ts';
import { TestSettings } from './test-settings.svelte.ts';
import { view_hash } from './views.ts';
import type {
	Snapshot,
	Update,
	UsageSummary,
	WireCommand,
} from './wire/index.ts';

const usage: UsageSummary = {
	totals: {
		turns: 2,
		requests: 3,
		tools: 4,
		tool_errors: 1,
		input_tokens: 1200,
		output_tokens: 300,
		cache_read_tokens: 0,
		cost_usd: 0.02,
		duration_ms: 4500,
	},
	tools: [{ name: 'read', calls: 3, errors: 0, avg_ms: 12 }],
};

const scripted = (
	text: string,
	...requests: ChangeRequest[]
): ChatModel => ({
	async reply(input) {
		for (const char of text)
			input.on_event({ type: 'text', delta: char });

		for (const request of requests) await input.on_change!(request);
	},
});

const running: { stop(): void }[] = [];

afterEach(() => {
	for (const server of running.splice(0)) server.stop();
});

async function open(
	model: ChatModel,
	options: {
		files?: Record<string, string>;
		views?: ViewRunner;
		sources?: WidgetSource[];
		build_view?: (source: string) => Promise<string>;
		shell?: CommandRunner;
		agents?: AgentsPort;
		commands?: WebOptions['commands'];
	} = {},
) {
	const files = options.files ?? {};

	const conversation = new Conversation({
		model,
		writer: memory_writer(files),
		views: options.views,
		sources: options.sources,
		shell: options.shell,
	});

	const settings = new TestSettings();

	const web = await start_web({
		conversation,
		services: {
			usage: () => usage,
			read_file: async (path) => {
				if (path.includes('secret'))
					throw new Error('Denied: ' + path);

				return 'text of ' + path;
			},
		},
		settings,
		build_view: options.build_view,
		commands: options.commands,
		extensions: options.agents && [
			{ id: 'agents', agents: () => options.agents },
		],
	});

	running.push(web, { stop: () => conversation.dispose() });
	const base = new URL(web.url);
	const token = base.searchParams.get('token')!;
	const origin = base.origin;
	const cookie = `svarness_web=${token}`;

	const post = (
		body: unknown,
		headers: Record<string, string> = {},
	) =>
		fetch(origin + '/action', {
			method: 'POST',
			headers: {
				cookie,
				'content-type': 'application/json',
				...headers,
			},
			body: typeof body === 'string' ? body : JSON.stringify(body),
		});

	return {
		web,
		conversation,
		settings,
		files,
		token,
		origin,
		cookie,
		post,
		get: (path: string, headers: Record<string, string> = {}) =>
			fetch(origin + path, { headers: { cookie, ...headers } }),
	};
}

// The status of a GET that names `host`, which fetch will not let a test set.
function status_with_host(port: string, path: string, host: string) {
	return new Promise<number | undefined>((resolve, reject) => {
		request({ port, path, headers: { host } }, (res) => {
			res.resume();
			resolve(res.statusCode);
		})
			.on('error', reject)
			.end();
	});
}

type Event = { event: string; data: string };

// Reads server-sent events from a fetch response.
async function sse(response: Response) {
	const reader = response.body!.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	const events: Event[] = [];

	async function next(): Promise<Event> {
		while (!events.length) {
			const chunk = await reader.read();

			if (chunk.done) throw new Error('stream ended');
			buffer += decoder.decode(chunk.value, { stream: true });
			let end;

			while ((end = buffer.indexOf('\n\n')) >= 0) {
				const block = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				const event = /^event: (.*)$/m.exec(block)?.[1];
				const data = /^data: (.*)$/m.exec(block)?.[1];

				if (event && data) events.push({ event, data });
			}
		}

		return events.shift()!;
	}

	let state!: Snapshot;

	async function snapshot() {
		const first = await next();
		expect(first.event).toBe('snapshot');
		state = JSON.parse(first.data);

		return true;
	}

	await until(snapshot, undefined, 'the initial SSE snapshot');

	async function wait(
		done: (state: Snapshot, event?: string) => boolean,
	) {
		if (done(state)) return 0;
		let updates = 0;

		async function advance() {
			const { event, data } = await next();

			if (event === 'snapshot')
				Object.assign(state, JSON.parse(data));
			else {
				updates++;
				const update: Update = JSON.parse(data);
				const messages = state.messages.slice(0, update.count);

				for (const { index, message } of update.changes)
					messages[index] = message;
				Object.assign(state, update.state, { messages });
			}

			return done(state, event);
		}

		await until(
			advance,
			undefined,
			`SSE state matching ${String(done)}`,
		);

		return updates;
	}

	return { state, wait, next, close: () => reader.cancel() };
}

test('every request needs the token, and the Host must be loopback', async () => {
	const s = await open(scripted('hi'));
	expect((await fetch(s.origin + '/')).status).toBe(401);
	expect((await fetch(s.origin + '/?token=wrong')).status).toBe(401);
	expect((await fetch(s.origin + '/events')).status).toBe(401);
	expect((await fetch(s.origin + '/api/usage')).status).toBe(401);
	expect(
		(
			await fetch(s.origin + '/action', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{"action":"stop"}',
			})
		).status,
	).toBe(401);
	// A token in the query only counts for GET.
	expect(
		(
			await fetch(`${s.origin}/action?token=${s.token}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{"action":"stop"}',
			})
		).status,
	).toBe(401);

	// DNS rebinding: right token, someone else's name. fetch cannot set Host.
	const port = new URL(s.origin).port;
	const link = `/?token=${s.token}`;

	expect(
		await status_with_host(port, link, `evil.example:${port}`),
	).toBe(403);
	expect(await status_with_host(port, link, '127.0.0.1:1')).toBe(403);
	expect(
		await status_with_host(port, link, `localhost:${port}`),
	).toBe(200);
});

test('the first page load sets an HttpOnly SameSite=Strict cookie and sends no CORS headers', async () => {
	const s = await open(scripted('hi'));
	const page = await fetch(`${s.origin}/?token=${s.token}`);
	expect(page.status).toBe(200);
	expect(page.headers.get('content-type')).toContain('text/html');
	const cookie = page.headers.get('set-cookie')!;
	expect(cookie).toContain(`svarness_web=${s.token}`);
	expect(cookie).toContain('HttpOnly');
	expect(cookie).toContain('SameSite=Strict');
	expect(page.headers.get('access-control-allow-origin')).toBeNull();
	expect(page.headers.get('content-security-policy')).toContain(
		"default-src 'none'",
	);
	const html = await page.text();
	expect(html).toContain('/app.js');
	expect(html).not.toContain(s.token);
	// The cookie alone opens the other routes.
	const css = await s.get('/app.css');
	expect(css.status).toBe(200);
	expect(html).toContain('<link rel="stylesheet" href="/app.css">');
	const first_paint = await css.text();
	expect(first_paint).toStartWith(':root {');
	const initial = new Session().theme;
	expect(initial).toEqual(themes[0]);

	for (const [key, value] of Object.entries(theme_vars(initial)))
		expect(first_paint).toContain(`${key}: ${value};`);

	const js = await s.get('/app.js');
	expect(js.status).toBe(200);
	expect(js.headers.get('content-type')).toContain('javascript');
	expect((await js.text()).length).toBeGreaterThan(10_000);
	expect((await s.get('/nope')).status).toBe(404);
}, 30_000);

test('events start with a snapshot, then deliver an update after a send', async () => {
	const s = await open(scripted('Hello there'));
	const response = await s.get('/events');
	expect(response.headers.get('content-type')).toContain(
		'text/event-stream',
	);
	const stream = await sse(response);
	const { state } = stream;
	expect(state.messages).toEqual([]);
	expect(state).toMatchObject({
		phase: 'idle',
		widgets: [],
		check: 'pnpm test',
	});
	expect(state.theme.name).toBe('Midnight');
	const client = new Session();
	client.apply_snapshot(state);
	expect(client.theme).toBe(state.theme);

	const sent = await s.post({ action: 'send', text: 'Hi' });
	expect(sent.status).toBe(202);

	const updates = await stream.wait(
		(x) =>
			x.phase === 'idle' && x.messages.at(-1)?.text === 'Hello there',
	);

	expect(state.messages.map((m) => m.role)).toEqual([
		'user',
		'assistant',
	]);
	expect(state.messages[0].text).toBe('Hi');
	// Eleven synchronous deltas arrive as far fewer sends.
	expect(updates).toBeLessThan(6);

	expect(state.activity_display).toBe('compact');
	expect(
		(await s.post({ action: 'set_activity', value: 'hidden' })).ok,
	).toBe(false);
	expect(
		(await s.post({ action: 'set_activity', value: 'expanded' })).ok,
	).toBe(true);
	await stream.wait((x) => x.activity_display === 'expanded');
	expect(s.settings.activity_display).toBe('expanded');
	s.settings.activity_display = 'compact';
	await stream.wait((x) => x.activity_display === 'compact');

	// The theme follows the terminal's setting.
	s.settings.active_theme = {
		...s.settings.active_theme,
		name: 'Desk',
		accent: '#123456',
	};
	await stream.wait((x) => x.theme.name === 'Desk');
	expect(state.theme.accent).toBe('#123456');
	await stream.close();
});

test('a late client gets the whole conversation, and a shrinking one gets a snapshot', async () => {
	const s = await open(scripted('answer'));
	await s.conversation.send('first');
	const stream = await sse(await s.get('/events'));
	expect(stream.state.messages.map((m) => m.text)).toEqual([
		'first',
		'answer',
	]);
	await s.conversation.rewind(0, { files: false });
	await stream.wait(
		(x, event) => event === 'snapshot' && x.messages.length === 0,
	);
	await stream.close();
});

test('actions are validated strictly', async () => {
	const s = await open(scripted('ok'));

	const bad: unknown[] = [
		'not json',
		'[]',
		'null',
		{},
		{ action: 'rm -rf' },
		{ action: 'send' },
		{ action: 'send', text: 5 },
		{ action: 'send', text: '   ' },
		{ action: 'send', text: 'x'.repeat(100_001) },
		{ action: 'send', text: 'hi', extra: true },
		{ action: 'send', text: 'hi', steer: 'yes' },
		{ action: 'send', text: 'hi', before: 0 },
		{ action: 'send', text: 'hi', before: '2' },
		{ action: 'unqueue' },
		{ action: 'unqueue', id: 0 },
		{ action: 'stop', text: 'hi' },
		{ action: 'approve' },
		{ action: 'approve_all' },
		{ action: 'decline' },
		{ action: 'toggle_mode' },
		{ action: 'continue' },
		{ action: 'unwatch' },
		{ action: 'unwatch', id: '1' },
		{ action: 'unwatch', id: 0 },
		{ action: 'unwatch', id: 1.5 },
		{ action: 'unwatch', id: 1, extra: true },
		{ action: 'pin' },
		{ action: 'pin', id: 0 },
		{ action: 'command' },
		{ action: 'command', text: 5 },
		{ action: 'command', text: 'check' },
		{ action: 'command', text: '/check ' },
		{ action: 'command', text: '/check', extra: true },
		{ action: 'command', text: '/new', before: 0 },
		{ action: 'command', text: '/new', before: '1' },
		{ action: 'command', text: '/new', steer: true },
		{ action: 'command', text: '/' + 'x'.repeat(100_000) },
		{ action: 'pick' },
		{ action: 'pick', pick: 'model' },
		{ action: 'pick', id: 'a/b' },
		{ action: 'pick', pick: 5, id: 'a' },
		{ action: 'pick', pick: 'model', id: '' },
		{ action: 'pick', pick: 'Model!', id: 'a' },
		{ action: 'pick', pick: 'model', id: 'a', extra: true },
		{ action: 'pick', pick: 'model', id: 'x'.repeat(300) },
	];

	for (const body of bad)
		expect((await s.post(body)).status).toBe(400);
	expect(s.conversation.messages).toEqual([]);

	const wrong_type = await s.post('{"action":"stop"}', {
		'content-type': 'text/plain',
	});

	expect(wrong_type.status).toBe(415);

	const cross_origin = await s.post(
		{ action: 'stop' },
		{ origin: 'http://evil.example' },
	);

	expect(cross_origin.status).toBe(403);
	expect((await s.post({ action: 'stop' })).status).toBe(200);
	const undone = await s.post({ action: 'undo' });
	expect(undone.status).toBe(200);
	expect(await undone.json()).toMatchObject({ reverted: 0 });
	expect((await s.get('/action')).status).toBe(404);
	expect(
		(
			await fetch(s.origin + '/', {
				method: 'PUT',
				headers: { cookie: s.cookie },
			})
		).status,
	).toBe(405);
});

test('a change applies at once and undo reverts it', async () => {
	const s = await open(
		scripted('Editing', {
			path: 'greet.ts',
			contents: 'export const hi = 1;\n',
		}),
	);

	const stream = await sse(await s.get('/events'));
	const { state } = stream;
	await s.post({ action: 'send', text: 'make it' });
	await stream.wait(
		(x) => x.phase === 'idle' && x.messages.length > 1,
	);
	expect(s.files['greet.ts']).toBe('export const hi = 1;\n');
	const change = state.messages.at(-1)!.changes![0];
	expect(change).toMatchObject({
		path: 'greet.ts',
		status: 'applied',
		created: true,
	});
	expect(change.diff).toContain('+ export const hi = 1;');
	expect(state.messages.at(-1)!.text).toContain('::change(index=0)');

	const undone = await s.post({ action: 'undo' });
	expect(await undone.json()).toMatchObject({
		ok: true,
		reverted: 1,
	});
	expect(s.files['greet.ts']).toBeUndefined();
	await stream.close();
});

test('a command runs at once and is sent with its output', async () => {
	const ran: string[] = [];

	const s = await open(
		{
			async reply(input) {
				input.on_event({ type: 'text', delta: 'Testing.' });
				await input.on_command!({
					command: 'pnpm test',
					timeout_seconds: 5,
				});
			},
		},
		{
			shell: {
				cwd: '/work',
				async run(command) {
					ran.push(command);

					return {
						exit_code: 0,
						timed_out: false,
						output: '3 pass\n',
						omitted: 0,
					};
				},
			},
		},
	);

	const stream = await sse(await s.get('/events'));
	const { state } = stream;
	await s.post({ action: 'send', text: 'test' });
	await stream.wait(
		(x) => x.phase === 'idle' && x.messages.length > 1,
	);
	expect(ran).toEqual(['pnpm test']);
	expect(state.messages.at(-1)!.commands![0]).toMatchObject({
		status: 'done',
		exit_code: 0,
		output: '3 pass\n',
	});
	expect(state.messages.at(-1)!.text).toContain('::command(index=0)');
	await stream.close();
});

test('/api/usage returns session and workspace totals and rejects other scopes', async () => {
	const s = await open(scripted('x'));

	for (const scope of ['session', 'workspace']) {
		const response = await s.get(`/api/usage?scope=${scope}`);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(usage);
	}

	expect((await s.get('/api/usage')).status).toBe(200);
	expect((await s.get('/api/usage?scope=all')).status).toBe(400);
});

test('/file serves a workspace file as plain text behind the token, and reports a denied read', async () => {
	const s = await open(scripted('x'));
	const ok = await s.get('/file?path=README.md');
	expect(ok.status).toBe(200);
	expect(ok.headers.get('content-type')).toContain('text/plain');
	expect(await ok.text()).toBe('text of README.md');
	expect((await s.get('/file')).status).toBe(400);
	expect((await s.get('/file?path=secret.pem')).status).toBe(404);
	expect(
		(await fetch(s.origin + '/file?path=README.md')).status,
	).toBe(401);
});

test('stop closes the port and open streams', async () => {
	const s = await open(scripted('x'));
	const stream = await sse(await s.get('/events'));
	s.web.stop();
	await rejects(stream.next());
	await rejects(
		fetch(s.origin + '/', { headers: { cookie: s.cookie } }),
	);
	s.web.stop();
});

// ---- model-written views ----

const view_source =
	'<Box><Text bold>{data.title}</Text><Chart rows={data.rows} /></Box>';

// A model that builds one view with this template.
const viewing = (template = view_source): ChatModel => ({
	async reply({ on_event, views }) {
		on_event({ type: 'text', delta: 'Here.' });
		await views?.create('Summary', template, 'return 1');
	},
});

const runner: ViewRunner = {
	async run() {
		return { title: 'Hi', rows: [{ label: 'a', value: 2 }] };
	},
};

// A bundler that records what it was asked to build.
function stub_builder() {
	const built: string[] = [];

	return {
		built,
		build_view: async (source: string) => {
			built.push(source);

			return '(()=>{})();';
		},
	};
}

test('views are sent by hash, without the template', async () => {
	const s = await open(viewing(), {
		views: runner,
		...stub_builder(),
	});

	await s.conversation.send('go');
	const stream = await sse(await s.get('/events'));
	await stream.close();
	expect(stream.state.messages[1].views).toEqual([
		{
			name: 'Summary',
			hash: view_hash(view_source),
			data: { title: 'Hi', rows: [{ label: 'a', value: 2 }] },
		},
	]);
	expect(JSON.stringify(stream.state)).not.toContain('<Chart');
});

test('a view bundle needs the token and a hash from the conversation', async () => {
	const stub = stub_builder();
	const s = await open(viewing(), { views: runner, ...stub });
	await s.conversation.send('go');
	const hash = view_hash(view_source);
	expect((await fetch(`${s.origin}/views/${hash}.js`)).status).toBe(
		401,
	);
	expect((await fetch(`${s.origin}/views/${hash}.html`)).status).toBe(
		401,
	);
	// A valid template that is not in the conversation is never built.
	const other = view_hash('<Text>other</Text>');
	expect((await s.get(`/views/${other}.js`)).status).toBe(404);

	for (const bad of [
		'/views/abc.js',
		`/views/${hash.toUpperCase()}.js`,
		`/views/${hash}.mjs`,
		`/views/${hash}.js/x`,
		`/views/../${hash}.js`,
	])
		expect((await s.get(bad)).status).toBe(404);
	expect(stub.built).toEqual([]);
	const js = await s.get(`/views/${hash}.js`);
	expect(js.status).toBe(200);
	expect(js.headers.get('content-type')).toContain('javascript');
	// Both routes reuse the checked bundle.
	expect((await s.get(`/views/${hash}.js`)).status).toBe(200);
	expect((await s.get(`/views/${hash}.html`)).status).toBe(200);
	expect(stub.built).toEqual([component_source(view_source)]);
});

test('a template that fails validation is refused and never built, even if stored', async () => {
	const stub = stub_builder();
	const s = await open(viewing(), { views: runner, ...stub });
	await s.conversation.send('go');
	const evil = '<Text>{globalThis.fetch}</Text>';
	s.conversation.messages[1].views![0].template = evil;
	const response = await s.get(`/views/${view_hash(evil)}.js`);
	expect(response.status).toBe(422);
	expect(await response.text()).toContain('Invalid view template');
	expect((await s.get(`/views/${view_hash(evil)}.html`)).status).toBe(
		422,
	);
	expect(stub.built).toEqual([]);
});

test('a view that recorded an error is not built', async () => {
	const stub = stub_builder();
	const s = await open(viewing(), { views: runner, ...stub });
	await s.conversation.send('go');
	s.conversation.messages[1].views![0].error = 'failed';
	expect(
		(await s.get(`/views/${view_hash(view_source)}.js`)).status,
	).toBe(404);
	expect(stub.built).toEqual([]);
});

test('the frame document is sandboxed, has no network and only runs its bundle', async () => {
	const s = await open(viewing(), {
		views: runner,
		...stub_builder(),
	});

	await s.conversation.send('go');
	const frame = await s.get(`/views/${view_hash(view_source)}.html`);
	expect(frame.status).toBe(200);
	expect(frame.headers.get('content-type')).toContain('text/html');
	const csp = frame.headers.get('content-security-policy')!;
	expect(csp).toContain("default-src 'none'");
	expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
	expect(csp).toContain('sandbox allow-scripts');
	expect(csp).not.toContain('allow-same-origin');
	expect(csp).toContain("frame-ancestors 'self'");
	expect(csp).not.toContain('unsafe-eval');
	expect(await frame.text()).toContain(
		'<script>(()=>{})();</script>',
	);
	// The page may frame its own origin only.
	const page = await s.get('/');
	expect(page.headers.get('content-security-policy')).toContain(
		"frame-src 'self'",
	);
});

test('a valid view builds into one script with no imports', async () => {
	const s = await open(viewing(), { views: runner });
	await s.conversation.send('go');
	const response = await s.get(`/views/${view_hash(view_source)}.js`);
	expect(response.status).toBe(200);
	const bundle = await response.text();
	expect(bundle.length).toBeGreaterThan(1000);
	// An IIFE: no static or dynamic imports, no exports, no module syntax.
	expect(bundle).not.toMatch(/(^|[;}\s])import\s*[\s{*"'(]/);
	expect(bundle).not.toMatch(/\bimport\.meta\b/);
	expect(bundle).not.toMatch(/(^|[;}\s])export\s*[{*]/);
	expect(bundle.trimStart()).toMatch(/^\(function\(\)\{/);
	// It speaks the frame protocol and reports its size.
	expect(bundle).toMatch(/["'`]render["'`]/);
	expect(bundle).toMatch(/["'`]size["'`]/);
	expect(bundle).toContain('ResizeObserver');
	// No network APIs from our code paths.
	expect(bundle).not.toMatch(
		/\bfetch\(|XMLHttpRequest|WebSocket|EventSource/,
	);
}, 30_000);

const png_head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const png_bytes = (extra = 0) =>
	Buffer.concat([Buffer.from(png_head), Buffer.alloc(extra, 7)]);

const upload = (
	bytes: Buffer,
	mime = 'image/png',
	name = 'a.png',
) => ({
	name,
	mime,
	data: bytes.toString('base64'),
});

test('send validates uploaded images like the terminal path', async () => {
	const s = await open(scripted('ok'));

	const with_images = (images: unknown) => ({
		action: 'send',
		text: 'hi',
		images,
	});

	const bad: unknown[] = [
		with_images('x'),
		with_images([null]),
		with_images([{ name: 'a.png' }]),
		with_images([{ ...upload(png_bytes()), extra: 1 }]),
		with_images(Array.from({ length: 5 }, () => upload(png_bytes()))),
		// Type not allowed, bytes not that type, not base64, empty, too big.
		with_images([upload(png_bytes(), 'image/svg+xml')]),
		with_images([upload(png_bytes(), 'image/jpeg')]),
		with_images([{ name: 'a.png', mime: 'image/png', data: '%%%%' }]),
		with_images([{ name: 'a.png', mime: 'image/png', data: '' }]),
		with_images([upload(png_bytes(5 * 1024 * 1024))]),
	];

	for (const body of bad)
		expect((await s.post(body)).status).toBe(400);
	expect(s.conversation.messages).toEqual([]);
});

test('an uploaded image reaches the conversation and is served by hash', async () => {
	const s = await open(scripted('seen'));
	const bytes = png_bytes(40);
	const stream = await sse(await s.get('/events'));
	const { state } = stream;

	const sent = await s.post({
		action: 'send',
		text: '[Image #1] what is this',
		images: [upload(bytes)],
	});

	expect(sent.status).toBe(202);
	await stream.wait(
		(x) => x.phase === 'idle' && x.messages.at(-1)?.text === 'seen',
	);
	expect(s.conversation.messages[0].images?.[0]).toMatchObject({
		name: 'a.png',
		mime: 'image/png',
		bytes: bytes.length,
	});
	// The snapshot carries the hash, not the data.
	const wire = state.messages[0].images![0];
	expect(wire).toEqual({
		name: 'a.png',
		bytes: bytes.length,
		hash: expect.stringMatching(/^[0-9a-f]{64}$/),
	});
	expect(JSON.stringify(state)).not.toContain(
		bytes.toString('base64'),
	);
	await stream.close();

	const image = await s.get(`/images/${wire.hash}`);
	expect(image.status).toBe(200);
	expect(image.headers.get('content-type')).toBe('image/png');
	expect(image.headers.get('x-content-type-options')).toBe('nosniff');
	expect(Buffer.from(await image.arrayBuffer())).toEqual(bytes);

	expect((await s.get('/images/' + '0'.repeat(64))).status).toBe(404);
	expect((await s.get('/images/not-a-hash')).status).toBe(404);
	const anonymous = await fetch(`${s.origin}/images/${wire.hash}`);
	expect(anonymous.status).toBe(401);
});

test('the snapshot marks pinned widgets, and the unwatch action unpins and stops one', async () => {
	const source: WidgetSource = {
		name: 'note',
		description: 'A test source.',
		args: {},
		start(_args, emit) {
			emit({ text: 'hi', status: 'ok' });
		},
	};

	const s = await open(scripted('ok'), { sources: [source] });
	const pinned = s.conversation.watch('note');
	const { state } = await sse(await s.get('/events'));
	expect(state.widgets.map((w) => [w.id, w.pinned])).toEqual([
		[pinned.id, true],
	]);
	expect((await s.post({ action: 'unwatch', id: 99 })).status).toBe(
		409,
	);
	expect((await s.post({ action: 'pin', id: 99 })).status).toBe(409);
	expect(
		(await s.post({ action: 'pin', id: pinned.id })).status,
	).toBe(200);
	expect(
		(await s.post({ action: 'unwatch', id: pinned.id })).status,
	).toBe(200);
	expect(pinned.live).toBe(false);
	expect(s.conversation.widgets).toEqual([]);
	expect(
		(await s.post({ action: 'unwatch', id: pinned.id })).status,
	).toBe(409);
});

test('Ctrl+Z during a reply is refused, not queued, even with commands', async () => {
	let release!: () => void;
	const run = vi.fn();

	const s = await open(
		{
			reply: () =>
				new Promise<void>((resolve) => (release = resolve)),
		},
		{
			commands: {
				list: () => [
					{
						id: 'undo',
						label: '/undo',
						description: 'Undo',
						args: false,
					},
				],
				run,
				pick: vi.fn(),
			},
		},
	);

	const stream = await sse(await s.get('/events'));
	await s.post({ action: 'send', text: 'start' });
	await stream.wait((x) => x.phase === 'replying');
	const refused = await s.post({ action: 'undo' });
	expect(refused.status).toBe(409);
	expect(await refused.text()).toContain('Finish the current turn');
	expect(run).not.toHaveBeenCalled();
	release();
});

test('a send during a turn is queued or steered, shown, and can be taken back to edit', async () => {
	const steered: string[] = [];
	const sent: string[] = [];
	let step!: () => void;
	let release!: () => void;

	const s = await open({
		reply(input) {
			sent.push(input.messages.at(-1)!.text);
			input.on_event({ type: 'text', delta: 'working' });
			step = () => {
				for (const m of input.steer?.() ?? []) steered.push(m.text);
			};

			return new Promise<void>((resolve) => (release = resolve));
		},
	});

	const png_data = png_bytes(4).toString('base64');
	const stream = await sse(await s.get('/events'));
	const { state } = stream;
	expect(state.queue).toEqual([]);
	await s.post({ action: 'send', text: 'start' });
	await stream.wait((x) => x.phase === 'replying');

	const queued = await s.post({
		action: 'send',
		text: 'later [Image #1]',
		images: [{ name: 'a.png', mime: 'image/png', data: png_data }],
	});

	expect(queued.status).toBe(202);
	expect(await queued.json()).toEqual({ ok: true, queued: true });
	await s.post({ action: 'send', text: 'drop me' });
	await s.post({ action: 'send', text: 'and tests', steer: true });
	await stream.wait((x) => x.queue.length === 3);
	expect(state.queue.map((q) => [q.text, q.kind, q.images])).toEqual([
		['later [Image #1]', 'message', 1],
		['drop me', 'message', 0],
		['and tests', 'steer', 0],
	]);

	const [later, drop] = state.queue;
	const taken = await s.post({ action: 'unqueue', id: later.id });
	expect(await taken.json()).toEqual({
		ok: true,
		text: 'later [Image #1]',
		images: [{ name: 'a.png', mime: 'image/png', data: png_data }],
		before: drop.id,
	});

	// Sent again after an edit, it goes back to its place.
	await s.post({
		action: 'send',
		text: 'later, edited',
		before: drop.id,
	});
	await stream.wait((x) => x.queue[0]?.text === 'later, edited');
	expect(state.queue.map((q) => q.text)).toEqual([
		'later, edited',
		'drop me',
		'and tests',
	]);
	await s.post({ action: 'unqueue', id: state.queue[0].id });
	expect(
		(await s.post({ action: 'unqueue', id: drop.id })).status,
	).toBe(200);
	expect(
		(await s.post({ action: 'unqueue', id: drop.id })).status,
	).toBe(409);

	step();
	expect(steered).toEqual(['and tests']);
	await stream.wait((x) => x.queue.length === 0);
	await s.post({ action: 'send', text: 'after' });
	release();
	await until(() => sent.length === 2);
	expect(sent).toEqual(['start', 'after']);
	release();
	await stream.close();
});

// A team of one agent whose conversation the test drives.
function team_of(...names: string[]): AgentsPort & {
	sent: string[];
	stopped: string[];
	users: number;
} {
	const agents = names.map((name) => ({
		name,
		status: 'running',
		tool: 'read',
		branch: `agents/${name}`,
		finished: false,
		conversation: new Conversation({
			model: scripted(`from ${name}`),
			writer: memory_writer(),
		}),
	}));

	const sent: string[] = [];
	const stopped: string[] = [];

	const port = {
		sent,
		stopped,
		users: 0,
		listed: agents,
		agent: (name: string) => agents.find((a) => a.name === name),
		send(name: string, text: string) {
			if (!port.agent(name)) throw new Error('no such agent');
			sent.push(`${name}: ${text}`);
		},
		stop: (name: string) => void stopped.push(name),
		user_sent: () => {
			port.users++;
		},
	};

	return port;
}

test('the page lists agents and shows the one it opens', async () => {
	const agents = team_of('fixer', 'docs');
	const s = await open(scripted('coordinator'), { agents });
	await agents.listed[0]!.conversation!.send('task');
	await s.conversation.send('hello');

	const stream = await sse(await s.get('/events'));
	const { state } = stream;

	expect(state.agents).toEqual([
		{
			name: 'fixer',
			status: 'running',
			detail: 'read',
			branch: 'agents/fixer',
			finished: false,
		},
		{
			name: 'docs',
			status: 'running',
			detail: 'read',
			branch: 'agents/docs',
			finished: false,
		},
	]);
	expect(state.viewing).toBeNull();
	expect(state.messages[0]!.text).toBe('hello');

	expect(
		(await s.post({ action: 'agent_view', name: 'fixer' })).status,
	).toBe(200);
	await stream.wait((x) => x.viewing === 'fixer');
	expect(state.messages[0]!.text).toBe('task');
	expect(state.queue).toEqual([]);

	expect(
		(await s.post({ action: 'agent_view', name: 'nobody' })).status,
	).toBe(404);
	expect((await s.post({ action: 'agent_view' })).status).toBe(200);
	await stream.wait((x) => x.viewing === null);
	expect(state.messages[0]!.text).toBe('hello');
	await stream.close();
});

test('view bundles, frames and images follow only the open conversation', async () => {
	const agents = team_of('fixer');
	const stub = stub_builder();
	const s = await open(viewing(), { agents, views: runner, ...stub });
	const agent = agents.listed[0].conversation!;
	const template = '<Text>Agent</Text>';

	const image = (bytes: Buffer) => ({
		...upload(bytes),
		bytes: bytes.length,
	});

	await agent.send('task');
	// Seed the transcript directly. The agent still takes text only.
	agent.messages[0].images = [image(png_bytes(1))];
	agent.messages[1].views = [{ name: 'Agent', template, data: null }];
	await s.conversation.send('hello', [image(png_bytes())]);

	const stream = await sse(await s.get('/events'));
	const { state } = stream;

	const assets = () => {
		const view = `/views/${state.messages[1].views![0].hash}`;

		return [
			`${view}.js`,
			`${view}.html`,
			`/images/${state.messages[0].images![0].hash}`,
		];
	};

	const check = async (paths: string[], status: number) => {
		for (const path of paths) {
			const response = await s.get(path);
			expect(response.status, path).toBe(status);
			expect(response.headers.get('cache-control')).toBe('no-store');
		}
	};

	const parent = assets();
	await check(parent, 200);
	await s.post({ action: 'agent_view', name: 'fixer' });
	await stream.wait((x) => x.viewing === 'fixer');
	const child = assets();
	await check(parent, 404);
	await check(child, 200);

	await s.post({ action: 'agent_view' });
	await check(child, 404);
	await check(parent, 200);
	expect(stub.built).toHaveLength(2);
	await stream.close();
});

test('a send with an agent goes to the agent, a plain one to the coordinator', async () => {
	const agents = team_of('fixer');
	const s = await open(scripted('ok'), { agents });

	const sent = await s.post({
		action: 'send',
		text: 'look again',
		agent: 'fixer',
	});

	expect(sent.status).toBe(202);
	expect(agents.sent).toEqual(['fixer: look again']);
	expect(agents.users).toBe(0);
	expect(s.conversation.messages).toEqual([]);

	expect(
		(await s.post({ action: 'send', text: 'hi', agent: 'nobody' }))
			.status,
	).toBe(404);

	expect(
		(
			await s.post({
				action: 'send',
				text: 'hi',
				agent: 'fixer',
				images: [{ name: 'a.png', mime: 'image/png', data: 'AA==' }],
			})
		).status,
	).toBe(400);

	await s.post({ action: 'send', text: 'to the coordinator' });
	expect(agents.users).toBe(1);
	expect(agents.sent).toHaveLength(1);

	expect(
		(await s.post({ action: 'agent_stop', name: 'fixer' })).status,
	).toBe(200);
	expect(
		(await s.post({ action: 'agent_hide', id: 'fixer' })).status,
	).toBe(409);
	expect(agents.listed).toHaveLength(1);
	expect(agents.stopped).toEqual(['fixer']);
	expect(
		(await s.post({ action: 'agent_stop', name: 'x' })).status,
	).toBe(404);
	expect((await s.post({ action: 'agent_stop' })).status).toBe(400);
});

test('the page runs the commands the terminal lists, and only those', async () => {
	const ran: string[] = [];

	const list: WireCommand[] = [
		{
			id: 'check',
			label: '/check',
			description: 'Set the check',
			args: true,
		},
		{ id: 'boom', label: '/boom', description: 'Fails', args: false },
	];

	const s = await open(scripted('ok'), {
		agents: team_of('fixer'),
		commands: {
			list: (viewing) => (viewing ? [] : list),
			async pick(pick, id) {
				ran.push(`${pick}:${id}`);

				if (id === 'bad') throw new Error('Not a row.');

				return pick === 'model'
					? {
							kind: 'pick',
							pick: 'logout',
							title: 'Next',
							options: [{ id: 'z', label: 'Z', description: '' }],
						}
					: { kind: 'message', notice: [[{ text: 'Chosen.' }]] };
			},
			async run(text, before) {
				ran.push(text);

				if (text === '/check npm test') expect(before).toBe(7);

				if (text === '/boom') throw new Error('It failed.');

				return text === '/check'
					? { kind: 'done' }
					: { kind: 'message', notice: [[{ text: 'Check set.' }]] };
			},
		},
	});

	const stream = await sse(await s.get('/events'));
	const { state } = stream;
	expect(state.commands).toEqual(list);

	await s.post({ action: 'agent_view', name: 'fixer' });
	await stream.wait((x) => x.viewing === 'fixer');
	expect(state.commands).toEqual([]);

	for (const action of [
		{ action: 'command', text: '/check' },
		{ action: 'command', text: '/undo' },
		{ action: 'send', text: 'wrong recipient' },
		{ action: 'stop' },
		{ action: 'pick', pick: 'theme', id: 'dark' },
		{ action: 'undo' },
		{ action: 'pin', id: 1 },
		{ action: 'unwatch', id: 1 },
		{ action: 'unqueue', id: 1 },
	]) {
		const denied = await s.post(action);
		expect(denied.status).toBe(409);
		expect(await denied.text()).toContain('/agents');
	}

	expect(ran).toEqual([]);
	await s.post({ action: 'agent_view' });
	// The shortcut cannot bypass a command list that omits /undo.
	expect((await s.post({ action: 'undo' })).status).toBe(409);

	const done = await s.post({ action: 'command', text: '/check' });
	expect(done.status).toBe(200);
	expect(await done.json()).toEqual({
		ok: true,
		outcome: { kind: 'done' },
	});

	const message = await s.post({
		action: 'command',
		text: '/check npm test',
		before: 7,
	});

	expect(await message.json()).toEqual({
		ok: true,
		outcome: { kind: 'message', notice: [[{ text: 'Check set.' }]] },
	});

	const failed = await s.post({ action: 'command', text: '/boom' });
	expect(failed.status).toBe(409);
	expect(await failed.text()).toContain('It failed.');

	const refused = await s.post({ action: 'command', text: '/model' });
	expect(refused.status).toBe(409);
	expect(await refused.text()).toContain('runs in the terminal');
	expect(ran).toEqual(['/check', '/check npm test', '/boom']);

	const chosen = await s.post({
		action: 'pick',
		pick: 'theme',
		id: 'dark',
	});

	expect(await chosen.json()).toEqual({
		ok: true,
		outcome: { kind: 'message', notice: [[{ text: 'Chosen.' }]] },
	});

	const second = await s.post({
		action: 'pick',
		pick: 'model',
		id: 'a/b',
	});

	expect((await second.json()).outcome).toMatchObject({
		kind: 'pick',
		title: 'Next',
	});

	const refused_row = await s.post({
		action: 'pick',
		pick: 'model',
		id: 'bad',
	});

	expect(refused_row.status).toBe(409);
	expect(await refused_row.text()).toContain('Not a row.');
});

test('without commands from the terminal the page has none and the action is refused', async () => {
	const s = await open(scripted('ok'));
	const { state } = await sse(await s.get('/events'));
	expect(state.commands).toEqual([]);

	expect(
		(await s.post({ action: 'command', text: '/check' })).status,
	).toBe(409);

	expect(
		(await s.post({ action: 'pick', pick: 'model', id: 'a/b' }))
			.status,
	).toBe(409);
});
