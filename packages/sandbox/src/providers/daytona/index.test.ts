import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as v from 'valibot';
import {
	read_sandbox_file,
	write_sandbox_file,
} from '../../transfer.ts';
import type { DaytonaFetch } from './api.ts';
import {
	create_daytona_provider,
	type DaytonaProviderOptions,
} from './index.ts';

const api_key = 'dtn_secret_key';
const api_url = 'https://daytona.test/api';
const toolbox = 'https://proxy.test/toolbox';

type Remote = {
	id: string;
	name: string;
	state: string;
	labels: Record<string, string>;
	toolboxProxyUrl: string;
	/** Daytona sends null while there is nothing to report. */
	errorReason: string | null;
};

const labels_schema = v.record(v.string(), v.string());

const execute_request_schema = v.object({
	command: v.string(),
	cwd: v.optional(v.string()),
});

const create_request_schema = v.looseObject({
	name: v.string(),
	labels: labels_schema,
});

type Created = v.InferOutput<typeof create_request_schema>;

let home: string;

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), 'svarness-daytona-'));
});

afterEach(async () => {
	await rm(home, { recursive: true, force: true });
});

/**
 * A Daytona whose sandboxes run each command with this machine's `sh`
 * and a HOME of their own, so the wrapper runs for real.
 */
function fake_daytona() {
	const remotes = new Map<string, Remote>();
	const created: Created[] = [];
	const calls: string[] = [];
	let next = 1;
	// Daytona's list is eventually consistent: while set, it shows this.
	let frozen: Remote[] | undefined;

	const by = (id_or_name: string) =>
		[...remotes.values()].find(
			(remote) =>
				remote.id === id_or_name || remote.name === id_or_name,
		);

	async function handle(request: Request) {
		const url = new URL(request.url);
		const path = url.pathname;

		calls.push(`${request.method} ${path}`);

		if (request.headers.get('Authorization') !== `Bearer ${api_key}`)
			return Response.json(
				{ message: 'Unauthorized' },
				{ status: 401 },
			);

		if (url.origin === new URL(toolbox).origin) {
			if (path.endsWith('/process/execute')) {
				const body = v.parse(
					execute_request_schema,
					await request.json(),
				);

				const result = execFileSync('sh', ['-c', body.command], {
					cwd: body.cwd ?? home,
					env: { PATH: process.env.PATH, HOME: home },
					encoding: 'utf8',
				});

				return Response.json({ exitCode: 0, result });
			}

			const file = url.searchParams.get('path') ?? '';

			if (path.endsWith('/files/upload-v2')) {
				await writeFile(
					file,
					new Uint8Array(await request.arrayBuffer()),
				);

				return Response.json({});
			}

			if (path.endsWith('/files/download'))
				return new Response(await readFile(file));
		}

		const parts = path
			.replace('/api/sandbox', '')
			.split('/')
			.filter(Boolean);

		const [target = '', action] = parts.map(decodeURIComponent);

		if (path === '/api/sandbox' && request.method === 'POST') {
			const body = v.parse(
				create_request_schema,
				await request.json(),
			);

			created.push(body);

			if (by(body.name))
				return Response.json({ message: 'exists' }, { status: 409 });

			const id = `id-${next++}`;

			const remote: Remote = {
				id,
				name: body.name,
				// Started by the next read, so open waits once.
				state: 'creating',
				labels: body.labels,
				toolboxProxyUrl: toolbox,
				// A real reply has null here; the schema reads it as nothing.
				errorReason: null,
			};

			remotes.set(id, remote);

			return Response.json(remote);
		}

		if (path === '/api/sandbox' && request.method === 'GET') {
			const wanted = v.parse(
				labels_schema,
				JSON.parse(url.searchParams.get('labels') ?? '{}'),
			);

			const items = (frozen ?? [...remotes.values()]).filter(
				(remote) =>
					Object.entries(wanted).every(
						([k, v]) => remote.labels[k] === v,
					),
			);

			// Two pages: the cursor is followed.
			const cursor = url.searchParams.get('cursor');

			return Response.json(
				cursor
					? { items: items.slice(1), nextCursor: null }
					: {
							items: items.slice(0, 1),
							nextCursor: items.length > 1 ? 'next' : null,
						},
			);
		}

		const remote = by(target);

		if (!remote)
			return Response.json(
				{ message: `Sandbox ${target} not found` },
				{ status: 404 },
			);

		if (request.method === 'DELETE') {
			remotes.delete(remote.id);

			return Response.json({});
		}

		if (action === 'stop') remote.state = 'stopped';
		else if (action === 'start') remote.state = 'starting';
		else if (remote.state !== 'stopped') remote.state = 'started';

		return Response.json(remote);
	}

	const send: DaytonaFetch = (url, init) =>
		handle(new Request(url, init));

	return {
		remotes,
		created,
		calls,
		fetch: send,
		/** From now on the list keeps showing what it shows now. */
		freeze: () => {
			frozen = [...remotes.values()];
		},
	};
}

/** The message a promise rejects with; empty when it resolves. */
const failure = (work: Promise<unknown>) =>
	work.then(
		() => '',
		(cause: unknown) => (cause instanceof Error ? cause.message : ''),
	);

function provider_for(
	daytona: ReturnType<typeof fake_daytona>,
	options: Partial<DaytonaProviderOptions> = {},
) {
	return create_daytona_provider({
		folder: home,
		key: api_key,
		api_url,
		fetch: daytona.fetch,
		poll_ms: 1,
		...options,
	});
}

test('open creates a labelled sandbox with auto-stop on and runs commands in its work folder', async () => {
	const daytona = fake_daytona();

	const provider = provider_for(daytona, {
		image: 'svarness-node',
		session: 'session-1',
		network: { allow: ['*.npmjs.org', 'github.com'] },
	});

	const sandbox = await provider.open('ada');

	expect(daytona.created[0]).toEqual({
		name: 'svarness-ada',
		snapshot: 'svarness-node',
		labels: {
			'svarness.scope': 'svarness',
			'svarness.name': 'ada',
			'svarness.session': 'session-1',
		},
		autoStopInterval: 15,
		domainAllowList: '*.npmjs.org,github.com',
	});
	expect(await provider_for(daytona).list()).toEqual([
		{ name: 'ada', session: 'session-1' },
	]);
	expect(sandbox.root).toBe(join(home, 'work'));

	const result = await sandbox.shell(
		`echo "it's out"; echo err >&2; exit 3`,
	);

	expect(result).toEqual({
		stdout: "it's out\n",
		stderr: 'err\n',
		exit_code: 3,
		timed_out: false,
	});
	expect((await sandbox.shell('pwd')).stdout.trim()).toBe(
		sandbox.root,
	);
});

test('network none blocks everything; auto-stop is an option', async () => {
	const daytona = fake_daytona();

	await provider_for(daytona, {
		network: 'none',
		auto_stop_minutes: 60,
	}).open('ada');

	expect(daytona.created[0]).toMatchObject({
		networkBlockAll: true,
		autoStopInterval: 60,
	});
});

test('open starts a stopped sandbox instead of creating another', async () => {
	const daytona = fake_daytona();
	const provider = provider_for(daytona);
	const first = await provider.open('ada');

	await first.stop();
	expect([...daytona.remotes.values()][0]?.state).toBe('stopped');

	await provider.open('ada');
	expect(daytona.created).toHaveLength(1);
	expect(daytona.calls).toContain('POST /api/sandbox/id-1/start');
	expect([...daytona.remotes.values()][0]?.state).toBe('started');
});

test('upload and download move bytes through the toolbox', async () => {
	const daytona = fake_daytona();
	const sandbox = await provider_for(daytona).open('ada');
	const content = new Uint8Array(200 * 1024).map((_, i) => i % 251);
	const path = `${sandbox.root}/big.bin`;

	await write_sandbox_file(sandbox, path, content);
	expect(daytona.calls).toContain(
		'POST /toolbox/id-1/files/upload-v2',
	);
	expect(new Uint8Array(await readFile(path))).toEqual(content);

	const back = await read_sandbox_file(
		sandbox,
		'big.bin',
		1024 * 1024,
	);

	expect(daytona.calls).toContain('GET /toolbox/id-1/files/download');
	expect(new Uint8Array(back)).toEqual(content);

	const read = await sandbox.read_file('big.bin', 1024 * 1024);

	expect(read.content).toEqual(content);
});

test('list follows pages and remove deletes by name', async () => {
	const daytona = fake_daytona();
	const provider = provider_for(daytona);

	await provider.open('ada');
	await provider.open('grace');
	daytona.remotes.set('other', {
		id: 'other',
		name: 'not-ours',
		state: 'started',
		labels: {},
		toolboxProxyUrl: toolbox,
		errorReason: null,
	});

	expect(await provider.list()).toEqual([
		{ name: 'ada' },
		{ name: 'grace' },
	]);

	await provider.remove('ada');
	await provider.remove('ada');
	expect(await provider.list()).toEqual([{ name: 'grace' }]);

	const grace = await provider.open('grace');

	await grace.destroy();
	expect([...daytona.remotes.keys()]).toEqual(['other']);
});

test('exists reads the sandbox by name, so a list lagging behind a create does not matter', async () => {
	const daytona = fake_daytona();

	daytona.freeze();
	await provider_for(daytona).open('ada');

	const fresh = provider_for(daytona);

	expect(await fresh.list()).toEqual([]);
	expect(await fresh.exists('ada')).toBe(true);
	expect(await fresh.exists('grace')).toBe(false);
});

test('a list that lags behind a delete no longer lists the sandbox', async () => {
	const daytona = fake_daytona();
	const provider = provider_for(daytona);
	const ada = await provider.open('ada');

	await provider.open('grace');
	daytona.freeze();
	await ada.destroy();
	await provider.remove('grace');

	expect(await provider.list()).toEqual([]);
	expect(await provider.exists('ada')).toBe(false);
	expect(await provider.exists('grace')).toBe(false);
});

test.each([500, 429])(
	'a by-name read that fails with %i keeps the listed sandbox and does not fail the list',
	async (status) => {
		const daytona = fake_daytona();
		const provider = provider_for(daytona);

		await provider.open('ada');
		await provider.open('grace');

		const failing: DaytonaFetch = (url, init) =>
			url.pathname.endsWith('/sandbox/svarness-ada') &&
			init.method === 'GET'
				? Promise.resolve(
						Response.json({ message: 'no' }, { status }),
					)
				: daytona.fetch(url, init);

		expect(
			await provider_for(daytona, { fetch: failing }).list(),
		).toEqual([{ name: 'ada' }, { name: 'grace' }]);
	},
);

test('a sandbox another window deleted is not listed while the list lags', async () => {
	const daytona = fake_daytona();

	await provider_for(daytona).open('ada');
	daytona.freeze();
	daytona.remotes.clear();

	expect(await provider_for(daytona).list()).toEqual([]);
});

test('without a key every call says so and nothing is sent', async () => {
	const daytona = fake_daytona();
	const provider = provider_for(daytona, { key: undefined });

	for (const call of [
		provider.open('ada'),
		provider.list(),
		provider.remove('ada'),
	])
		expect(await failure(call)).toContain('Daytona needs an API key');

	expect(daytona.calls).toEqual([]);
});

test('errors never carry the key', async () => {
	const daytona = fake_daytona();

	const echoing: DaytonaFetch = async () =>
		Response.json({ message: `bad key ${api_key}` }, { status: 400 });

	const refused = provider_for(daytona, { key: 'wrong' });

	expect(await failure(refused.list())).toContain(
		'the API key was refused',
	);

	const message = await failure(
		provider_for(daytona, { fetch: echoing }).list(),
	);

	expect(message).toContain('(400)');
	expect(message).not.toContain(api_key);
});

test('a command Daytona ends at its timeout is timed out, not failed', async () => {
	const daytona = fake_daytona();

	// Daytona answers 408 at its own timeout, before svarness's reply
	// deadline, so the reply is read as the timeout it is.
	// `open` runs its work-folder command first; the second execute is
	// the command under test.
	let executes = 0;

	const timed_out_fetch: DaytonaFetch = (url, init) =>
		String(url).endsWith('/process/execute') && ++executes > 1
			? Promise.resolve(
					Response.json(
						{ message: 'command execution timeout' },
						{ status: 408 },
					),
				)
			: daytona.fetch(url, init);

	const provider = create_daytona_provider({
		folder: home,
		key: api_key,
		api_url,
		fetch: timed_out_fetch,
		poll_ms: 1,
	});

	const sandbox = await provider.open('ada');

	const result = await sandbox.shell('sleep 10', {
		timeout_ms: 1000,
	});

	expect(result).toEqual({
		stdout: '',
		stderr: '',
		exit_code: null,
		timed_out: true,
	});
});
