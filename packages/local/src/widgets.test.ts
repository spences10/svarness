import {
	Widget,
	type WidgetSource,
	type WidgetValue,
} from '@svarness/core';
import { until } from '@svarness/test-support';
import { execFileSync } from 'node:child_process';
import {
	mkdir,
	mkdtemp,
	rm,
	symlink,
	unlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
	afterEach,
	beforeEach,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import {
	create_local_sources,
	create_workspace_tools,
	parse_status,
} from './index.ts';

let root: string;
let tools: Awaited<ReturnType<typeof create_workspace_tools>>;
let check: readonly string[] | undefined;
let running: Widget[] = [];

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'svarness-widgets-'));
	tools = await create_workspace_tools(root);
	check = undefined;
});

afterEach(async () => {
	for (const widget of running) widget.stop();
	running = [];
	await rm(root, { recursive: true, force: true });
});

function source(name: string): WidgetSource {
	return create_local_sources({
		cwd: root,
		read: tools.read,
		check: () => check,
	}).find((s) => s.name === name)!;
}

function start(name: string, args: Record<string, string> = {}) {
	const widget = new Widget(1, source(name), args);
	running.push(widget);

	return widget;
}

const data = (widget: Widget) => widget.value.data as any;

const wait_for = (
	widget: Widget,
	test: (v: WidgetValue) => boolean,
) => until(() => test(widget.value));

test('the sources are file, git_status and check, with documented arguments', () => {
	const sources = create_local_sources({
		cwd: root,
		read: tools.read,
	});

	expect(sources.map((s) => s.name)).toEqual([
		'file',
		'git_status',
		'check',
	]);
	expect(Object.keys(sources[0].args)).toEqual(['path']);
	expect(sources[0].args.path.required).toBe(true);
});

test('file shows the file, follows edits and renames over it, and reports missing', async () => {
	await writeFile(join(root, 'a.txt'), 'one\ntwo\n');
	const widget = start('file', { path: 'a.txt' });
	await widget.ready();
	expect(widget.value.status).toBe('ok');
	expect(widget.value.text).toBe('one\ntwo\n');
	expect(data(widget)).toEqual({
		path: 'a.txt',
		lines: 2,
		text: 'one\ntwo',
	});
	await sleep(50);
	await writeFile(join(root, 'a.txt'), 'changed\n');
	await wait_for(widget, (v) => v.text === 'changed\n');
	// An atomic replace, as the workspace writer does.
	await tools.writer.write(
		'a.txt',
		'changed\n',
		'replaced\n',
		new AbortController().signal,
	);
	await wait_for(widget, (v) => v.text === 'replaced\n');
	await unlink(join(root, 'a.txt'));
	await wait_for(widget, (v) => v.status === 'error');
	expect(widget.value.text).toBe('missing');
	await writeFile(join(root, 'a.txt'), 'back\n');
	await wait_for(widget, (v) => v.text === 'back\n');
	expect(widget.value.status).toBe('ok');
});

test('file truncates its display data to 200 lines, and the model text to the widget bound', async () => {
	const lines = Array.from({ length: 500 }, (_, i) => `line ${i}`);
	await writeFile(join(root, 'big.txt'), lines.join('\n') + '\n');
	const widget = start('file', { path: 'big.txt' });
	await widget.ready();
	expect(data(widget).lines).toBe(500);
	expect(data(widget).text.split('\n')).toHaveLength(200);
	expect(Buffer.byteLength(widget.value.text)).toBeLessThanOrEqual(
		16_384,
	);
});

test('file reads as the read tool does: symlinks resolved, a folder that appears later', async () => {
	await writeFile(join(root, 'real.txt'), 'x');
	await symlink('real.txt', join(root, 'link.txt'));

	const linked = start('file', { path: 'link.txt' });
	await linked.ready();
	expect(linked.value.text).toBe('x');
	linked.stop();
	const late = start('file', { path: 'new/dir/f.txt' });
	await late.ready();
	expect(late.value.text).toBe('missing');
	await mkdir(join(root, 'new/dir'), { recursive: true });
	await writeFile(join(root, 'new/dir/f.txt'), 'hi');
	await wait_for(late, (v) => v.text === 'hi');
});

test('each file watcher publishes only changes, including errors', async (ctx) => {
	vi.useFakeTimers();
	ctx.onTestFinished(() => void vi.useRealTimers());
	const read = vi.fn(async () => 'missing');
	const [file] = create_local_sources({ cwd: root, read });
	// A missing parent selects polling, so every refresh is deterministic.
	const args = { path: 'absent/a.txt' };
	const first = new AbortController();
	const second = new AbortController();
	const statuses: string[] = [];
	const emit = (value: WidgetValue) => statuses.push(value.status);
	await file.start(
		args,
		(value) => {
			emit(value);
			first.abort();
		},
		first.signal,
	);
	await file.start(args, emit, second.signal);
	expect(statuses).toEqual(['ok', 'ok']);
	await vi.advanceTimersByTimeAsync(1000);
	read.mockRejectedValue(new Error('Not found: a.txt'));
	await vi.advanceTimersByTimeAsync(2000);
	read.mockResolvedValue('missing');
	await vi.advanceTimersByTimeAsync(1000);
	expect(statuses).toEqual(['ok', 'ok', 'error', 'ok']);
	second.abort();
	expect(vi.getTimerCount()).toBe(0);
});

test('stopping a file widget closes its watcher', async () => {
	await writeFile(join(root, 'a.txt'), 'one');
	const widget = start('file', { path: 'a.txt' });
	await widget.ready();
	widget.stop();
	await writeFile(join(root, 'a.txt'), 'two');
	await sleep(300);
	expect(widget.value.text).toBe('one');
});

test('parse_status reads branch, statuses and renames', () => {
	expect(
		parse_status(
			'## main...origin/main [ahead 1]\n M a.ts\n?? .env\nA  b/c.ts\nR  old.ts -> new.ts\n',
		),
	).toEqual({
		branch: 'main',
		entries: [
			{ status: 'M', path: 'a.ts' },
			{ status: '??', path: '.env' },
			{ status: 'A', path: 'b/c.ts' },
			{ status: 'R', path: 'old.ts -> new.ts' },
		],
	});
	expect(parse_status('## No commits yet on trunk\n').branch).toBe(
		'trunk',
	);
});

let git_ok = true;

try {
	execFileSync('git', ['--version'], { stdio: 'ignore' });
} catch {
	git_ok = false;
}

const git_test = git_ok ? test : test.skip;

const git = (...args: string[]) =>
	execFileSync(
		'git',
		[
			'-C',
			root,
			'-c',
			'user.name=t',
			'-c',
			'user.email=t@t',
			...args,
		],
		{
			stdio: 'ignore',
		},
	);

git_test(
	'git_status lists changes, follows new files and commits',
	async () => {
		git('init', '-q', '-b', 'main');
		await writeFile(join(root, 'a.ts'), 'a');
		git('add', 'a.ts');
		git('commit', '-q', '-m', 'init');
		const widget = start('git_status');
		await widget.ready();
		expect(data(widget)).toEqual({ branch: 'main', entries: [] });
		expect(widget.value.text).toContain('Working tree clean.');
		await writeFile(join(root, 'a.ts'), 'changed');
		await writeFile(join(root, 'b.ts'), 'new');
		await wait_for(
			widget,
			(v) => (v.data as any)?.entries.length === 2,
		);
		expect(data(widget).entries).toEqual([
			{ status: 'M', path: 'a.ts' },
			{ status: '??', path: 'b.ts' },
		]);
		expect(widget.value.text).toBe(
			'On branch main\nM  a.ts\n?? b.ts',
		);
		git('add', '-A');
		git('commit', '-q', '-m', 'two');
		await wait_for(
			widget,
			(v) => (v.data as any)?.entries.length === 0,
		);
	},
);

git_test(
	'git_status reports a folder that is not a repository',
	async () => {
		const widget = start('git_status');
		await widget.ready();
		expect(widget.value).toEqual({
			status: 'error',
			text: 'Not a git repository.',
		});
	},
);

test('check without a configured command is an error, and picks up one set later', async () => {
	const widget = start('check');
	await widget.ready();
	expect(widget.value).toEqual({
		status: 'error',
		text: 'No check configured (/check)',
	});
	check = [process.execPath, '-e', 'console.log("ok")'];
	await writeFile(join(root, 'x.ts'), 'x');
	await wait_for(widget, (v) => v.status === 'ok');
	expect(data(widget)).toMatchObject({ exit_code: 0, output: 'ok' });
});

test('check runs the configured argv on start and again after a change, keeping the output tail', async () => {
	await writeFile(join(root, 'count.txt'), '0');
	check = [
		process.execPath,
		'-e',
		'for (let i = 0; i < 60; i++) console.log("line " + i); process.exit(require("node:fs").readFileSync("count.txt", "utf8") === "0" ? 1 : 0)',
	];
	const widget = start('check');
	await widget.ready();
	expect(widget.value.status).toBe('error');
	expect(data(widget).exit_code).toBe(1);
	const output = data(widget).output.split('\n');
	expect(output).toHaveLength(40);
	expect(output.at(-1)).toBe('line 59');
	expect(widget.value.text).toStartWith('Check failed:');
	await sleep(100);
	await writeFile(join(root, 'count.txt'), '1');
	await wait_for(widget, (v) => (v.data as any)?.exit_code === 0);
	expect(widget.value.status).toBe('ok');
	expect(widget.value.text).toStartWith('Check passed:');
	expect(data(widget).command).toContain('-e');
});

test('a change during a run aborts it and only the new run reports', async () => {
	await writeFile(join(root, 'mode.txt'), 'slow');
	check = [
		process.execPath,
		'-e',
		'const m = require("node:fs").readFileSync("mode.txt", "utf8"); if (m === "slow") setTimeout(() => {}, 30000); else console.log(m)',
	];
	const widget = start('check');
	await wait_for(widget, (v) => v.status === 'running');
	await sleep(100);
	await writeFile(join(root, 'mode.txt'), 'fast');
	const started = Date.now();
	await wait_for(widget, (v) => v.status === 'ok');
	expect(Date.now() - started).toBeLessThan(5000);
	expect(data(widget).output).toBe('fast');
});

test('a check that cannot start is an error, and stopping aborts a running check', async () => {
	check = ['/nonexistent/svarness-check'];
	const failed = start('check');
	await wait_for(failed, (v) => v.status === 'error');
	expect(failed.value.text).toBe('The check could not run.');
	failed.stop();
	check = [process.execPath, '-e', 'setTimeout(() => {}, 30000)'];
	const slow = start('check');
	await wait_for(slow, (v) => v.status === 'running');
	slow.stop();
	expect(slow.live).toBe(false);
});
