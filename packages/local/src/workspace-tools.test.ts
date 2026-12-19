import { ToolFailure } from '@svarness/core';
import {
	max_output_chars,
	max_script_chars,
	read_page_bytes,
	read_page_lines,
} from '@svarness/domain';
import { path_exists } from '@svarness/test-support';
import { rejects } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	chmod,
	link,
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	rm,
	stat,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { create_workspace_tools, run_check } from './index.ts';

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

test.each([true, false])(
	'mention discovery is recursive and respects ignores (Git: %s)',
	async (git) => {
		if (git) {
			execFileSync('git', ['init', '-q'], { cwd: root });
			await writeFile(join(root, 'gone'), '');
			execFileSync('git', ['add', 'gone'], { cwd: root });
			await rm(join(root, 'gone'));
		}

		await writeFile(join(root, '.gitignore'), 'ignored/\n');
		await mkdir(join(root, 'ignored'));
		await writeFile(join(root, 'ignored/secret'), '');
		await symlink(parent, join(root, 'outside'));
		const { entries } = await tools.list_files('.', signal);
		expect(entries).toContain('src/hello.txt');
		expect(entries).not.toContain('ignored/secret');
		expect(entries).not.toContain('gone');
		expect(entries.some((p) => p.startsWith('outside/'))).toBe(false);
		expect((await tools.list_files('src/', signal)).entries).toEqual([
			'hello.txt',
		]);
		await expect(
			tools.list_files('outside/', signal),
		).rejects.toThrow();
		await expect(
			tools.list_files('.', AbortSignal.abort()),
		).rejects.toThrow();
		expect(await tools.list('.', signal)).not.toContain('hello.txt');
	},
);

test('direct tools read and list every name, following symlinks', async () => {
	await writeFile(join(root, '.env'), 'fixture');
	await mkdir(join(root, '.git'));
	await writeFile(join(root, '.git/config'), 'git fixture');
	await symlink('src/hello.txt', join(root, 'alias'));
	await symlink('src', join(root, 'linked'));
	await link(join(root, '.env'), join(root, 'twice'));
	execFileSync('mkfifo', [join(root, 'pipe')]);
	expect(await tools.list('.', signal)).toBe(
		'.env\n.git/\nalias\nlinked/\npipe\nsrc/\ntwice',
	);
	expect(await tools.list('src', signal)).toBe('hello.txt');
	expect(await tools.list('linked', signal)).toBe('hello.txt');
	expect(await tools.read('./src/hello.txt', signal)).toBe(
		'hello, 🌍!\n',
	);
	expect(await tools.read('alias', signal)).toBe('hello, 🌍!\n');
	expect(await tools.read('linked/hello.txt', signal)).toBe(
		'hello, 🌍!\n',
	);
	expect(await tools.read('.env', signal)).toBe('fixture');
	expect(await tools.read('twice', signal)).toBe('fixture');
	expect(await tools.read('.git/config', signal)).toBe('git fixture');

	for (const path of ['pipe', 'src'])
		await rejects(tools.read(path, signal));
	await rejects(tools.list('alias', signal));
});

test('read and list reach outside the workspace, by absolute path and under ~/', async () => {
	const home = join(parent, 'home');

	await mkdir(join(home, 'docs'), { recursive: true });
	await writeFile(join(home, 'docs/note.txt'), 'note');
	await writeFile(join(parent, 'beside.txt'), 'beside');
	const mine = await create_workspace_tools(root, { home });

	expect(await mine.read('~/docs/note.txt', signal)).toBe('note');
	expect(await mine.list('~/docs', signal)).toBe('note.txt');
	expect(await mine.read('../beside.txt', signal)).toBe('beside');
	expect(await mine.read(join(parent, 'beside.txt'), signal)).toBe(
		'beside',
	);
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
	await rm(join(root, path));
	expect(await writer.write(path, 'updated\n', 'x', signal)).toBe(
		'stale',
	);
	expect(await path_exists(join(root, path))).toBe(false);
	expect(await readdir(join(root, 'src'))).toEqual([]);
});

test('writer resolves any file path, through symlinks, and says where the write lands', async () => {
	const { writer } = tools;

	await symlink(parent, join(root, 'outside'));
	await symlink('src/hello.txt', join(root, 'alias'));
	expect(await writer.resolve('new/dir/a.txt', signal)).toEqual({
		path: 'new/dir/a.txt',
	});
	expect(await writer.resolve('.env', signal)).toEqual({
		path: '.env',
	});
	expect(await writer.resolve('..notes', signal)).toEqual({
		path: '..notes',
	});
	expect(await writer.resolve('alias', signal)).toEqual({
		path: 'src/hello.txt',
	});
	expect(await writer.resolve('outside/escaped', signal)).toEqual({
		path: join(parent, 'escaped'),
	});
	expect(await writer.resolve('../beside.txt', signal)).toEqual({
		path: join(parent, 'beside.txt'),
	});

	for (const path of ['src', 'src/', 'src/..', '.', ''])
		await rejects(writer.resolve(path, signal));
});

test('writer writes dotfiles, hard-linked files and files outside the workspace', async () => {
	const { writer } = tools;

	expect(await writer.write('.env', null, 'S=1', signal)).toBe(
		'applied',
	);
	await link(join(root, '.env'), join(root, 'twice'));
	expect(await writer.snapshot('twice', signal)).toBe('S=1');
	expect(await writer.write('twice', 'S=1', 'S=2', signal)).toBe(
		'applied',
	);
	expect(await readFile(join(root, 'twice'), 'utf8')).toBe('S=2');

	const outside = join(parent, 'escaped');

	expect(await writer.write(outside, null, 'out', signal)).toBe(
		'applied',
	);
	expect(await readFile(outside, 'utf8')).toBe('out');
	expect(await writer.remove(outside, 'out', signal)).toBe('applied');
	expect(await path_exists(outside)).toBe(false);
});

test('a full UTF-8 snapshot can be edited and restored, but invalid edits leave it intact', async () => {
	const { writer } = tools;
	const path = 'src/hello.txt';
	const before = await writer.snapshot(path, signal);
	const text = '\ufeffa\0b\t\r\f\x1b\x7f\n' + 'é'.repeat(600_000);
	expect(await writer.write(path, before, text, signal)).toBe(
		'applied',
	);
	expect(await writer.snapshot(path, signal)).toBe(text);

	expect(await tools.read_text(path, signal)).toBe(text);
	expect(await tools.read(path, signal)).toContain(
		'\ufeffa\0b\t\r\f\x1b\x7f\n',
	);
	expect(await writer.write(path, text + 'x', 'stale', signal)).toBe(
		'stale',
	);
	await rejects(writer.write(path, text, '\ud800', signal), /UTF-8/);
	expect(await writer.snapshot(path, signal)).toBe(text);

	expect(await writer.write(path, text, before!, signal)).toBe(
		'applied',
	);
	expect(await writer.snapshot(path, signal)).toBe(before);
});

test('writer refuses folders and a cancelled write', async () => {
	const { writer } = tools;

	for (const path of ['src/', 'src/..']) {
		await rejects(writer.snapshot(path, signal));
		await rejects(writer.write(path, null, 'x', signal));
	}

	await rejects(writer.snapshot('src', signal));
	await rejects(
		writer.write('a.txt', null, 'x', AbortSignal.abort()),
	);
	expect(await path_exists(join(root, 'a.txt'))).toBe(false);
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

test('odd paths are left to the operating system, and a missing one is named', async () => {
	await rejects(tools.list('', signal));
	await rejects(tools.list('src\0bad', signal));
	expect(await tools.list('../workspace', signal)).toBe('src/');
	expect(await tools.list('src/../src', signal)).toBe('hello.txt');
	await rejects(tools.read('missing', signal), {
		message: /^Not found: missing\./,
	});
	await rejects(tools.read('C:\\temp', signal), {
		message: /^Not found: C:\\temp\./,
	});
});

test('read pages a large file by line, retaining complete UTF-8 lines', async () => {
	const huge = 'x'.repeat(1_048_577);
	const page = 'é'.repeat(read_page_bytes / 2);

	const text =
		'x\n'.repeat(read_page_lines) + `${huge}\n${page}\nlast\n`;

	await writeFile(join(root, 'large'), text);
	const first = await tools.read('large', signal);
	expect(first).toContain(`offset=${read_page_lines + 1}`);

	const read = (offset: number, limit?: number) =>
		tools.read('large', signal, { offset, limit });

	expect(await read(read_page_lines + 1)).toContain('run_command');
	expect(await read(read_page_lines + 2)).toContain(
		`${page}\n\n[Showing`,
	);
	expect(await read(read_page_lines + 3)).toBe('last\n');
	expect(await read(2, 2)).toMatch(/^x\nx\n\n\[.*offset=4/);
	await rejects(read(read_page_lines + 5), /beyond end of file/);
});

test('read_image sniffs bytes without consuming the image header', async () => {
	const image = Buffer.from('GIF89a\0\0');
	await writeFile(join(root, 'picture'), image);

	const detect = (b: Uint8Array) =>
		b[0] === 71 ? 'image/gif' : undefined;

	expect(await tools.read_image('picture', signal, detect)).toEqual({
		mime: 'image/gif',
		data: image.toString('base64'),
	});
	expect(
		await tools.read_image('src/hello.txt', signal, detect),
	).toBeUndefined();
});

test('list sorts before the default or requested entry limit and honors cancellation', async () => {
	await Promise.all(
		Array.from({ length: 500 }, (_, i) =>
			writeFile(join(root, `entry${i}`), ''),
		),
	);
	const lines = (await tools.list('.', signal)).split('\n');
	expect(lines.at(-1)).toContain('Entry limit 500 reached');
	expect(lines).not.toContain('src/');
	expect(await tools.list('.', signal, { limit: 1 })).toMatch(
		/^entry0\n\n\[.*limit=2/,
	);
	expect(await tools.list('.', signal, { limit: 501 })).toMatch(
		/entry99\nsrc\/$/,
	);
	await rejects(tools.read('src/hello.txt', AbortSignal.abort()));
	await rejects(tools.list('.', AbortSignal.abort()));
});

test('real QuickJS worker exposes only scoped read/list, with text output and JSON results', async () => {
	const source = `
		text(await tools.list({}));
		console.log(await tools.list({path:'src'}));
		return {text:await tools.read({path:'src/hello.txt'}), tools:Object.keys(tools).sort(),
			host:[typeof process,typeof require,typeof fetch,typeof WebSocket]};`;

	const lines = (await tools.codemode(source, signal)).split('\n');
	expect(lines.slice(0, 2)).toEqual(['src/', 'hello.txt']);
	expect(JSON.parse(lines[2])).toEqual({
		text: 'hello, 🌍!\n',
		tools: ['list', 'read'],
		host: Array(4).fill('undefined'),
	});
	await rejects(
		tools.codemode('await tools.read({path:"missing"})', signal),
		{ message: /Not found: missing/ },
	);
	await rejects(tools.codemode('await tools.read(42)', signal), {
		message: /tools\.read\(\{path:'README\.md'\}\)/,
	});
	await rejects(
		tools.codemode('throw new Error("script failed")', signal),
		{ message: /script failed/ },
	);
});

test('codemode preserves large output for context capture and bounds VM memory', async () => {
	const output = await tools.codemode(
		`return "x".repeat(${max_output_chars + 1})`,
		signal,
	);

	expect(output).toBe('x'.repeat(max_output_chars + 1));

	const allocate =
		'return new ArrayBuffer(32 * 1024 * 1024).byteLength';

	expect(await tools.codemode(allocate, signal)).toBe(
		String(32 * 1024 * 1024),
	);
	await rejects(tools.view_script(allocate, signal));
});

test('only views restrict script length and file calls', async () => {
	const batch = `for (let i=0; i<17; i++) await tools.list({}); return 17`;
	const source = batch.padEnd(max_script_chars + 1);
	expect(await tools.codemode(source, signal)).toBe('17');
	await rejects(tools.view_script(source, signal), {
		message: new RegExp(String(max_script_chars)),
	});
	await rejects(tools.view_script(batch, signal), {
		message: /16 file calls/,
	});
	expect(
		await tools.view_script(
			'return Object.keys(tools).sort()',
			signal,
		),
	).toEqual(['list', 'read']);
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
		['await tools.read({path:"missing"})', /Not found: missing/],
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

test('writer does not remove a folder or a file whose text differs', async () => {
	const { writer } = tools;

	await rejects(writer.remove('src/', 'x', signal));
	await rejects(writer.remove('src', 'x', signal));
	expect(await writer.remove('src/hello.txt', 'x', signal)).toBe(
		'stale',
	);
	expect(await readFile(join(root, 'src/hello.txt'), 'utf8')).toBe(
		'hello, 🌍!\n',
	);
});

async function failure(run: Promise<unknown>) {
	try {
		await run;
	} catch (error) {
		if (!(error instanceof Error)) throw error;

		return error;
	}

	throw new Error('Expected a failure.');
}

const not_found = (path: string) =>
	`Not found: ${path}. Paths are relative to the workspace root (. is the root), absolute, or start with ~/. Use list on the parent folder to check the name.`;

test('read and list fail with ToolFailure messages written for the model', async () => {
	await writeFile(join(root, 'file.txt'), 'x');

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
			() => tools.read('', signal),
			'Expected a path relative to the workspace, absolute, or starting with ~/.',
		],
	] as const;

	for (const [run, message] of cases) {
		const error = await failure(run());
		expect(error).toBeInstanceOf(ToolFailure);
		expect(error.message).toBe(message);
	}
});

test('outside paths are echoed as given', async () => {
	const home = join(parent, 'home');

	await mkdir(join(home, 'docs'), { recursive: true });
	const custom = await create_workspace_tools(root, { home });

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
	for (const run of [
		() => tools.read('missing/deep.txt', signal),
		() => tools.read('src', signal),
		() => tools.list('src/hello.txt', signal),
		() => tools.read('src/hello.txt', signal, { offset: 20 }),
	]) {
		const { message } = await failure(run());
		expect(message).not.toContain(parent);
		expect(message).not.toContain(tmpdir());
		expect(message).not.toMatch(/\n\s+at /);
	}
});

test('other read errors are not ToolFailures, so the model never sees them', async () => {
	await writeFile(join(root, 'binary'), Buffer.from([0xff]));
	execFileSync('mkfifo', [join(root, 'pipe')]);

	for (const name of ['binary', 'pipe'])
		expect(
			await failure(tools.read(name, signal)),
		).not.toBeInstanceOf(ToolFailure);
});
