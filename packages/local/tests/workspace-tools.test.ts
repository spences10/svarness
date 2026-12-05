import type { WorkspaceTools } from '@sth/core';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { rejects } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	link,
	mkdir,
	mkdtemp,
	rename,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create_workspace_tools } from '../src';

let root: string, parent: string, tools: WorkspaceTools;
const signal = new AbortController().signal;
beforeEach(async () => {
	parent = await mkdtemp(join(tmpdir(), 'sth-tools-test-'));
	root = join(parent, 'workspace');
	await mkdir(join(root, 'src'), { recursive: true });
	await writeFile(join(root, 'src/hello.txt'), 'hello, 🌍!\n');
	tools = await create_workspace_tools(root);
});
afterEach(async () => {
	await rm(parent, { recursive: true, force: true });
});

test('direct tools read relative UTF-8 and list only visible, ordinary workspace entries', async () => {
	const hidden = [
		'.env',
		'.env.local',
		'.npmrc',
		'auth.json',
		'private.pem',
		'id_ed25519',
		'release.p12',
		'credentials.json',
	];
	for (const name of hidden)
		await writeFile(join(root, name), 'fixture');
	await mkdir(join(root, '.git'));
	await writeFile(join(root, '.git/config'), 'fixture');
	await symlink('src/hello.txt', join(root, 'alias'));
	await symlink('src', join(root, 'linked'));
	execFileSync('mkfifo', [join(root, 'pipe')]);
	expect(await tools.list('.', signal)).toBe('src/');
	expect(await tools.list('src', signal)).toBe('hello.txt');
	expect(await tools.read('./src/hello.txt', signal)).toBe(
		'hello, 🌍!\n',
	);
	for (const path of [
		...hidden,
		'.git/config',
		'alias',
		'linked/hello.txt',
		'pipe',
		'src',
	]) {
		await rejects(tools.read(path, signal));
	}
	for (const path of ['.git', 'linked', 'pipe', 'alias'])
		await rejects(tools.list(path, signal));
});

test('approved creates cannot overwrite a competing file or follow a symlink out of the workspace', async () => {
	const { prepare_create } = await create_workspace_tools(root);
	const write = await prepare_create('./notes.txt', signal);
	await writeFile(join(root, 'notes.txt'), 'external');
	expect(await write('reviewed', signal)).toBe('stale');
	expect(await Bun.file(join(root, 'notes.txt')).text()).toBe(
		'external',
	);
	await symlink(parent, join(root, 'outside'));
	for (const path of [
		'notes.txt',
		'outside/escaped',
		'../escaped',
		'.git/config',
		'.env',
		'/tmp/escaped',
	]) {
		await rejects(prepare_create(path, signal));
	}
	const nested = await prepare_create('src/new.txt', signal);
	await rename(join(root, 'src'), join(root, 'original'));
	await mkdir(join(root, 'src'));
	await rejects(nested('reviewed', signal), /directory changed/);
	expect(await Bun.file(join(root, 'src/new.txt')).exists()).toBe(
		false,
	);
});

test('a harmless-looking hard link cannot expose a private file', async () => {
	await writeFile(join(root, '.env'), 'fixture');
	await link(join(root, '.env'), join(root, 'public.txt'));
	await rejects(tools.read('public.txt', signal), {
		message: /multiple or removed links/,
	});
});

test('traversal, absolute paths and replaced workspace roots cannot redirect access', async () => {
	for (const path of [
		'/tmp',
		'C:\\temp',
		'\\\\server\\share',
		'../workspace',
		'src/../src',
		'src\0bad',
	]) {
		await rejects(tools.list(path, signal));
	}
	await rejects(tools.read('missing', signal), {
		message: /Workspace path/,
	});
	await rename(root, join(parent, 'original'));
	await mkdir(root);
	await rejects(tools.list('.', signal), { message: /root changed/ });
});

test('direct read rejects large or binary files, listing marks omitted entries and honors cancellation', async () => {
	await writeFile(join(root, 'large'), 'x'.repeat(16_385));
	await rejects(tools.read('large', signal), {
		message: /16384 bytes/,
	});
	for (const bytes of [[0, 4], [0xff]]) {
		await writeFile(join(root, 'binary'), Buffer.from(bytes));
		await rejects(tools.read('binary', signal), { message: /UTF-8/ });
	}
	await Promise.all(
		Array.from({ length: 101 }, (_, i) =>
			writeFile(join(root, `entry${i}`), ''),
		),
	);
	const lines = (await tools.list('.', signal)).split('\n');
	expect(lines).toHaveLength(101);
	expect(lines.at(-1)).toBe('[listing truncated]');
	await rejects(tools.read('src/hello.txt', AbortSignal.abort()));
	await rejects(tools.list('.', AbortSignal.abort()));
});

test('real QuickJS worker exposes only scoped read/list, with text output and JSON results', async () => {
	const source = `
		text(await tools.list({}));
		console.log(await tools.list({path:'src'}));
		return {text:await tools.read({path:'src/hello.txt'}), tools:Object.keys(tools).sort(),
			host:[typeof Bun,typeof process,typeof require,typeof fetch,typeof WebSocket]};`;
	const lines = (await tools.codemode(source, signal)).split('\n');
	expect(lines.slice(0, 2)).toEqual(['src/', 'hello.txt']);
	expect(JSON.parse(lines[2])).toEqual({
		text: 'hello, 🌍!\n',
		tools: ['list', 'read'],
		host: Array(5).fill('undefined'),
	});
	await rejects(
		tools.codemode('await tools.read({path:".env"})', signal),
		{ message: /Private workspace path/ },
	);
	await rejects(tools.codemode('await tools.read(42)', signal), {
		message: /Expected a workspace path/,
	});
	await rejects(
		tools.codemode('throw new Error("script failed")', signal),
		{ message: /script failed/ },
	);
});

test('sandbox bounds source, output, VM memory, call count and computation time', async () => {
	await rejects(tools.codemode(' '.repeat(16_385), signal), {
		message: /16384/,
	});
	const output = await tools.codemode(
		'return "x".repeat(20000)',
		signal,
	);
	expect(output.length).toBe(16_384);
	expect(output.endsWith('[output truncated]')).toBe(true);
	await rejects(
		tools.codemode(
			'return new ArrayBuffer(32 * 1024 * 1024).byteLength',
			signal,
		),
	);
	await rejects(
		tools.codemode(
			'for(let i=0;i<17;i++) await tools.list({})',
			signal,
		),
		{ message: /16 workspace calls/ },
	);
	await rejects(tools.codemode('while(true){}', signal), {
		message: /timeout/,
	});
	expect(await tools.codemode('return 2+2', signal)).toBe('4');
});

test('bound concurrent executions across workspaces and cancel a running script', async () => {
	const other = await create_workspace_tools(root);
	const controller = new AbortController();
	const active = [tools, other].map((t) =>
		t.codemode('while(true){}', controller.signal),
	);
	const outcomes = Promise.allSettled(active);
	await rejects(other.codemode('return 1', signal), {
		message: /busy/,
	});
	await Bun.sleep(100);
	controller.abort(new Error('user cancelled'));
	for (const outcome of await outcomes) {
		expect(outcome.status).toBe('rejected');
		if (outcome.status === 'rejected')
			expect(outcome.reason.message).toBe('user cancelled');
	}
});
