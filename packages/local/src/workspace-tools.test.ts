import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	chmod,
	link,
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	rename,
	rm,
	stat,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolFailure } from '@svarness/core';
import { guardrails_from } from './guardrails.ts';
import { create_workspace_tools, run_check } from './index.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { path_exists } from '@svarness/test-support';

let root: string,
	parent: string,
	tools: Awaited<ReturnType<typeof create_workspace_tools>>;

const signal = new AbortController().signal;

beforeEach(async () => {
	parent = await mkdtemp(join(tmpdir(), 'svarness-tools-test-'));
	root = join(parent, 'workspace');
	await mkdir(join(root, 'src'), { recursive: true });
	await writeFile(join(root, 'src/hello.txt'), 'hello, 🌍!\n');
	tools = await create_workspace_tools(root);
});

afterEach(async () => {
	await rm(parent, { recursive: true, force: true });
});

test('direct tools read relative UTF-8 and list only visible, ordinary entries', async () => {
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
	// Symlinks resolve to their real path, which must pass the denylist too.
	expect(await tools.read('alias', signal)).toBe('hello, 🌍!\n');
	expect(await tools.read('linked/hello.txt', signal)).toBe(
		'hello, 🌍!\n',
	);
	expect(await tools.list('linked', signal)).toBe('hello.txt');

	for (const path of [...hidden, '.git/config', 'pipe', 'src']) {
		await rejects(tools.read(path, signal));
	}

	for (const path of ['.git', 'pipe', 'alias'])
		await rejects(tools.list(path, signal));
});

test('writer creates files and missing folders but never overwrites a file that appeared', async () => {
	const { writer } = tools;
	expect(await writer.snapshot('./notes.txt', signal)).toBeNull();
	expect(await writer.snapshot('new/dir/a.txt', signal)).toBeNull();
	expect(await writer.write('notes.txt', null, 'first', signal)).toBe(
		'applied',
	);
	expect(await readFile(join(root, 'notes.txt'), 'utf8')).toBe(
		'first',
	);
	expect(await writer.write('notes.txt', null, 'again', signal)).toBe(
		'stale',
	);
	expect(await readFile(join(root, 'notes.txt'), 'utf8')).toBe(
		'first',
	);
	expect(
		await writer.write('new/dir/a.txt', null, 'nested', signal),
	).toBe('applied');
	expect(await readFile(join(root, 'new/dir/a.txt'), 'utf8')).toBe(
		'nested',
	);
	expect(
		(await readdir(root)).filter((n) => n.startsWith('.svarness-')),
	).toEqual([]);
});

test('writer replaces only when the file still matches, preserving its mode', async () => {
	const { writer } = tools;
	const path = 'src/hello.txt';
	await chmod(join(root, path), 0o750);
	const before = await writer.snapshot(path, signal);
	expect(before).toBe('hello, 🌍!\n');
	expect(await writer.write(path, 'not the text', 'x', signal)).toBe(
		'stale',
	);
	expect(await writer.write(path, before, 'updated\n', signal)).toBe(
		'applied',
	);
	expect(await readFile(join(root, path), 'utf8')).toBe('updated\n');
	expect((await stat(join(root, path))).mode & 0o777).toBe(0o750);
	// A replace of a file that has since vanished is stale, not a create.
	await rm(join(root, path));
	expect(await writer.write(path, 'updated\n', 'x', signal)).toBe(
		'stale',
	);
	expect(await path_exists(join(root, path))).toBe(false);
	expect(await readdir(join(root, 'src'))).toEqual([]);
});

test('writer refuses denylisted names, symlinks, hard links and oversized contents', async () => {
	const { writer } = tools;
	await symlink(parent, join(root, 'outside'));
	await symlink('src/hello.txt', join(root, 'alias'));
	await writeFile(join(root, '.env'), 'secret');
	await link(join(root, '.env'), join(root, 'public.txt'));

	for (const path of [
		'outside/escaped',
		'.git/config',
		'.env',
		'id_rsa',
		'src/',
		'src/..',
		'alias',
		'public.txt',
	]) {
		await rejects(writer.snapshot(path, signal));
		await rejects(writer.write(path, null, 'x', signal));
	}

	expect(await path_exists(join(parent, 'escaped'))).toBe(false);
	expect(await readFile(join(root, '.env'), 'utf8')).toBe('secret');
	await rejects(
		writer.write('big.txt', null, 'x'.repeat(262_145), signal),
		{ message: /Size limit/ },
	);
	await rejects(
		writer.write('a.txt', null, 'x', AbortSignal.abort()),
	);
	expect(await path_exists(join(root, 'a.txt'))).toBe(false);
});

test('a write staged before the destination folder is swapped does not escape', async () => {
	const { writer } = tools;
	await rename(join(root, 'src'), join(root, 'original'));
	await symlink(parent, join(root, 'src'));
	await rejects(writer.write('src/new.txt', null, 'x', signal));
	expect(await path_exists(join(parent, 'new.txt'))).toBe(false);
});

test('check runs argv without a shell and reports exit code and output', async () => {
	const result = await run_check(
		root,
		[
			process.execPath,
			'-e',
			'console.log("hi $HOME"); process.exit(7)',
		],
		signal,
	);

	expect(result).toMatchObject({ exitCode: 7, output: 'hi $HOME\n' });
});

test('a harmless-looking hard link cannot expose a private file', async () => {
	await writeFile(join(root, '.env'), 'fixture');
	await link(join(root, '.env'), join(root, 'public.txt'));
	await rejects(tools.read('public.txt', signal), {
		message: /multiple or removed links/,
	});
});

test('malformed paths and replaced workspace roots cannot redirect access', async () => {
	for (const path of [
		'C:\\temp',
		'\\\\server\\share',
		'src\0bad',
		'',
	]) {
		await rejects(tools.list(path, signal));
	}

	expect(await tools.list('../workspace', signal)).toBe('src/');
	expect(await tools.list('src/../src', signal)).toBe('hello.txt');
	await rejects(tools.read('missing', signal), {
		message: /^Not found: missing\./,
	});
	await rename(root, join(parent, 'original'));
	await mkdir(root);
	await rejects(tools.list('.', signal), { message: /root changed/ });
});

test('direct read rejects large or binary files, listing marks omitted entries and honors cancellation', async () => {
	await writeFile(join(root, 'large'), 'x'.repeat(1_048_577));
	await rejects(tools.read('large', signal), {
		message: /larger than the 1048576 byte read limit/,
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
		{ message: /not readable by policy/ },
	);
	await rejects(tools.codemode('await tools.read(42)', signal), {
		message: /tools\.read\(\{path:'README\.md'\}\)/,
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
		{ message: /16 tool calls\. Read fewer files/ },
	);
	await rejects(tools.codemode('while(true){}', signal), {
		message: /timeout/,
	});
	expect(await tools.codemode('return 2+2', signal)).toBe('4');
});

test('view scripts return fresh JSON data and reject non-JSON, oversized or failing results', async () => {
	const data = await tools.view_script(
		"const text = await tools.read({path:'src/hello.txt'}); return {lines: text.split('\\n'), n: 2, ok: true, none: null};",
		signal,
	);

	expect(data).toEqual({
		lines: ['hello, 🌍!', ''],
		n: 2,
		ok: true,
		none: null,
	});
	// The VM serializes its return value as JSON: Infinity becomes null.
	expect(
		await tools.view_script('return [1/0, new Date(0)]', signal),
	).toEqual([null, '1970-01-01T00:00:00.000Z']);

	for (const [code, message] of [
		['text("only output")', /must return a JSON value/],
		['return () => 1', /must return a JSON value/],
		['return 10n', /BigInt/],
		['return "x".repeat(70000)', /larger than 65536/],
		[
			'let a = []; let b = a; for (let i = 0; i < 40; i++) { b.push([]); b = b[0]; } return a',
			/deeper than 32/,
		],
		['await tools.read({path:".env"})', /not readable by policy/],
		['while(true){}', /timeout/],
	] as const)
		await rejects(tools.view_script(code, signal), {
			message: message,
		});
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
	await sleep(100);
	controller.abort(new Error('user cancelled'));

	for (const outcome of await outcomes) {
		expect(outcome.status).toBe('rejected');

		if (outcome.status === 'rejected')
			expect(outcome.reason.message).toBe('user cancelled');
	}
});

test('writer removes a file only while it still holds the expected text', async () => {
	const { writer } = tools;
	await writer.write('made/a.txt', null, 'one', signal);
	expect(await writer.remove('made/a.txt', 'other', signal)).toBe(
		'stale',
	);
	expect(await readFile(join(root, 'made/a.txt'), 'utf8')).toBe(
		'one',
	);
	expect(await writer.remove('made/a.txt', 'one', signal)).toBe(
		'applied',
	);
	expect(await path_exists(join(root, 'made/a.txt'))).toBe(false);
	// Already gone, or in a folder that is gone: stale, and nothing is created.
	expect(await writer.remove('made/a.txt', 'one', signal)).toBe(
		'stale',
	);
	expect(await writer.remove('nowhere/a.txt', 'one', signal)).toBe(
		'stale',
	);
	expect(await path_exists(join(root, 'nowhere'))).toBe(false);
	await rejects(
		writer.remove('made/a.txt', 'one', AbortSignal.abort()),
	);
});

test('writer refuses to remove denylisted names, symlinks and hard links', async () => {
	const { writer } = tools;
	await symlink(parent, join(root, 'outside'));
	await symlink('src/hello.txt', join(root, 'alias'));
	await writeFile(join(parent, 'escaped'), 'outside');
	await writeFile(join(root, '.env'), 'secret');
	await link(join(root, '.env'), join(root, 'public.txt'));

	for (const [path, expected] of [
		['outside/escaped', 'outside'],
		['.git/config', 'x'],
		['.env', 'secret'],
		['src/', 'x'],
		['alias', 'hello, 🌍!\n'],
		['public.txt', 'secret'],
	])
		await rejects(writer.remove(path, expected, signal));
	expect(await readFile(join(parent, 'escaped'), 'utf8')).toBe(
		'outside',
	);
	expect(await readFile(join(root, '.env'), 'utf8')).toBe('secret');
	expect(await readFile(join(root, 'public.txt'), 'utf8')).toBe(
		'secret',
	);
	expect(await readFile(join(root, 'src/hello.txt'), 'utf8')).toBe(
		'hello, 🌍!\n',
	);
});

async function failure(run: Promise<unknown>) {
	try {
		await run;
	} catch (error) {
		// SAFETY: every failure these tests expect is an Error.
		return error as Error;
	}

	throw new Error('Expected a failure.');
}

const not_found = (path: string) =>
	`Not found: ${path}. Paths are relative to the workspace root (. is the root), absolute, or start with ~/. Use list on the parent folder to check the name.`;

const unreadable = (verb: string, path: string) =>
	`Cannot ${verb} ${path}: it is not readable by policy. Do not retry it or look for a way around; use another path or ask the user.`;

test('read and list fail with ToolFailure messages written for the model', async () => {
	await writeFile(join(root, 'file.txt'), 'x');
	await writeFile(join(root, 'large'), 'x'.repeat(1_048_577));
	await writeFile(join(root, '.env'), 'S=1');
	await mkdir(join(root, '.git'));

	const cases = [
		[() => tools.read('nope/a.txt', signal), not_found('nope/a.txt')],
		[() => tools.list('nope', signal), not_found('nope')],
		[
			() => tools.read('file.txt/inner', signal),
			not_found('file.txt/inner'),
		],
		[
			() => tools.read('src', signal),
			'src is a directory, not a file. Use list to see its entries.',
		],
		[
			() => tools.list('file.txt', signal),
			'file.txt is not a directory. Use read if it is a file.',
		],
		[
			() => tools.read('large', signal),
			"large is larger than the 1048576 byte read limit, and read has no offset or limit. Use run_command to see part of it, for example head -c 100000 or sed -n '1,200p'.",
		],
		[() => tools.read('.env', signal), unreadable('read', '.env')],
		[() => tools.list('.git', signal), unreadable('list', '.git')],
		[
			() => tools.read('a:b', signal),
			'Expected a path relative to the workspace, absolute, or starting with ~/.',
		],
	] as const;

	for (const [run, message] of cases) {
		const error = await failure(run());
		expect(error).toBeInstanceOf(ToolFailure);
		expect(error.message).toBe(message);
	}
});

test('a denied path names neither the denylist nor its entry, and outside paths are echoed as given', async () => {
	const home = join(parent, 'home');
	await mkdir(join(home, 'docs'), { recursive: true });
	await writeFile(join(root, 'hush-1.dat'), 'x');
	await symlink('hush-1.dat', join(root, 'plain.txt'));

	const custom = await create_workspace_tools(root, {
		home,
		guardrails: () =>
			guardrails_from({
				deny: ['hush-*.dat'],
				allow: [],
				review_outside: true,
				hard_link_reads: [],
			}),
	});

	const direct = await failure(custom.read('hush-1.dat', signal));
	expect(direct).toBeInstanceOf(ToolFailure);
	expect(direct.message).toBe(unreadable('read', 'hush-1.dat'));
	expect(direct.message).not.toMatch(/\*|denylist|pattern/);

	// Reached through a symlink, the message names the path given only.
	const linked = await failure(custom.read('plain.txt', signal));
	expect(linked.message).toBe(unreadable('read', 'plain.txt'));

	for (const given of [
		'~/docs/none.txt',
		join(home, 'docs/none.txt'),
	])
		expect((await failure(custom.read(given, signal))).message).toBe(
			not_found(given),
		);

	expect((await failure(custom.read('~/docs', signal))).message).toBe(
		'~/docs is a directory, not a file. Use list to see its entries.',
	);
});

test('read and list messages carry no stack and no host path the model did not give', async () => {
	await writeFile(join(root, 'large'), 'x'.repeat(1_048_577));

	for (const run of [
		() => tools.read('missing/deep.txt', signal),
		() => tools.read('src', signal),
		() => tools.list('src/hello.txt', signal),
		() => tools.read('large', signal),
	]) {
		const { message } = await failure(run());
		expect(message).not.toContain(parent);
		expect(message).not.toContain(tmpdir());
		expect(message).not.toMatch(/\n\s+at /);
	}
});

test('other read errors are not ToolFailures, so the model never sees them', async () => {
	await writeFile(join(root, 'binary'), Buffer.from([0, 4]));
	await writeFile(join(root, 'twice'), 'x');
	await link(join(root, 'twice'), join(root, 'twice2'));
	execFileSync('mkfifo', [join(root, 'pipe')]);

	for (const name of ['binary', 'twice', 'pipe'])
		expect(
			await failure(tools.read(name, signal)),
		).not.toBeInstanceOf(ToolFailure);
});
