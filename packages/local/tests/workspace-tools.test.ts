import type { WorkspaceTools } from '@sth/core';
import { afterEach, beforeEach, expect, test } from 'bun:test';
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
		await expect(tools.read(path, signal)).rejects.toThrow();
	}
	for (const path of ['.git', 'linked', 'pipe', 'alias'])
		await expect(tools.list(path, signal)).rejects.toThrow();
});

test('a harmless-looking hard link cannot expose a private file', async () => {
	await writeFile(join(root, '.env'), 'fixture');
	await link(join(root, '.env'), join(root, 'public.txt'));
	await expect(tools.read('public.txt', signal)).rejects.toThrow(
		'multiple or removed links',
	);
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
		await expect(tools.list(path, signal)).rejects.toThrow();
	}
	await expect(tools.read('missing', signal)).rejects.toThrow(
		'Workspace path',
	);
	await rename(root, join(parent, 'original'));
	await mkdir(root);
	await expect(tools.list('.', signal)).rejects.toThrow(
		'root changed',
	);
});

test('direct read rejects large or binary files, listing marks omitted entries and honors cancellation', async () => {
	await writeFile(join(root, 'large'), 'x'.repeat(16_385));
	await expect(tools.read('large', signal)).rejects.toThrow(
		'16384 bytes',
	);
	for (const bytes of [[0, 4], [0xff]]) {
		await writeFile(join(root, 'binary'), Buffer.from(bytes));
		await expect(tools.read('binary', signal)).rejects.toThrow(
			'UTF-8',
		);
	}
	await Promise.all(
		Array.from({ length: 101 }, (_, i) =>
			writeFile(join(root, `entry${i}`), ''),
		),
	);
	const lines = (await tools.list('.', signal)).split('\n');
	expect(lines).toHaveLength(101);
	expect(lines.at(-1)).toBe('[listing truncated]');
	await expect(
		tools.read('src/hello.txt', AbortSignal.abort()),
	).rejects.toThrow();
	await expect(
		tools.list('.', AbortSignal.abort()),
	).rejects.toThrow();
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
	await expect(
		tools.codemode('await tools.read({path:".env"})', signal),
	).rejects.toThrow('Private workspace path');
	await expect(
		tools.codemode('await tools.read(42)', signal),
	).rejects.toThrow('Expected a workspace path');
	await expect(
		tools.codemode('throw new Error("script failed")', signal),
	).rejects.toThrow('script failed');
});

test('sandbox bounds source, output, VM memory, call count and computation time', async () => {
	await expect(
		tools.codemode(' '.repeat(16_385), signal),
	).rejects.toThrow('16384');
	const output = await tools.codemode(
		'return "x".repeat(20000)',
		signal,
	);
	expect(output.length).toBe(16_384);
	expect(output.endsWith('[output truncated]')).toBe(true);
	await expect(
		tools.codemode(
			'return new ArrayBuffer(32 * 1024 * 1024).byteLength',
			signal,
		),
	).rejects.toThrow();
	await expect(
		tools.codemode(
			'for(let i=0;i<17;i++) await tools.list({})',
			signal,
		),
	).rejects.toThrow('16 workspace calls');
	await expect(
		tools.codemode('while(true){}', signal),
	).rejects.toThrow('timeout');
	expect(await tools.codemode('return 2+2', signal)).toBe('4');
});

test('bound concurrent executions across workspaces and cancel a running script', async () => {
	const other = await create_workspace_tools(root);
	const controller = new AbortController();
	const active = [tools, other].map((t) =>
		t.codemode('while(true){}', controller.signal),
	);
	const outcomes = Promise.allSettled(active);
	await expect(other.codemode('return 1', signal)).rejects.toThrow(
		'busy',
	);
	await Bun.sleep(100);
	controller.abort(new Error('user cancelled'));
	for (const outcome of await outcomes) {
		expect(outcome.status).toBe('rejected');
		if (outcome.status === 'rejected')
			expect(outcome.reason.message).toBe('user cancelled');
	}
});
