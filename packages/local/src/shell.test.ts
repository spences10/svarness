import { until } from '@svarness/test-support';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	command_env,
	create_command_runner,
	max_command_output,
	run_shell,
} from './index.ts';

let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'svarness-shell-'));
	await mkdir(join(root, 'src'));
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

const alive = (pid: number) => {
	try {
		process.kill(pid, 0);

		return true;
	} catch {
		return false;
	}
};

const run = (
	command: string,
	timeout_ms?: number,
	signal = new AbortController().signal,
	on_output?: (text: string) => void,
) =>
	run_shell(root, command, {
		timeout_ms,
		signal,
		env: command_env({ PATH: process.env.PATH }),
		on_output,
	});

test('runs in the workspace root with bash and reports the exit code', async () => {
	const result = await run('pwd; echo out; echo err >&2; exit 3');

	expect(result.exit_code).toBe(3);
	expect(result.timed_out).toBe(false);
	expect(result.output).toContain(root);
	expect(result.output).toContain('out\n');
	expect(result.output).toContain('err\n');
});

test('commands get no stdin', async () => {
	const result = await run('cat; echo done');

	expect(result.output).toBe('done\n');
});

test('streams output as it arrives', async () => {
	const seen: string[] = [];
	await run('echo one; sleep 0.1; echo two', 10_000, undefined, (t) =>
		seen.push(t),
	);
	expect(seen.join('')).toBe('one\ntwo\n');
	expect(seen.length).toBeGreaterThan(1);
});

test('a timeout stops the whole process group', async () => {
	const pids: number[] = [];

	const result = await run(
		'sleep 30 & echo $!; wait',
		300,
		undefined,
		(t) => pids.push(Number(t.trim())),
	);

	expect(result.timed_out).toBe(true);
	expect(result.exit_code).toBeNull();
	await until(() => !alive(pids[0]));
});

test('aborting stops the whole process group', async () => {
	const controller = new AbortController();
	const pids: number[] = [];

	const pending = run(
		'sleep 30 & echo $!; wait',
		30_000,
		controller.signal,
		(t) => {
			pids.push(Number(t.trim()));
			controller.abort();
		},
	);

	const result = await pending;

	expect(result.timed_out).toBe(false);
	expect(result.exit_code).toBeNull();
	await until(() => !alive(pids[0]));
});

test('a quiet background job survives shell exit without holding the result open', async () => {
	const result = await run('sleep 30 & echo $!');
	const pid = Number(result.output.trim());

	expect(pid).toBeGreaterThan(1);

	try {
		expect(alive(pid)).toBe(true);
	} finally {
		if (alive(pid)) process.kill(pid, 'SIGKILL');
	}
});

test('active background writers drain before their result is returned', async () => {
	const result = await run(
		'(for i in 1 2 3 4 5 6; do sleep 0.03; echo $i; done) &',
	);

	expect(result.output).toBe('1\n2\n3\n4\n5\n6\n');
});

test('the complete output survives in a private file when the tail is clipped', async () => {
	const size = max_command_output + 5000;

	const result = await run(
		`echo head; head -c ${size} /dev/zero | tr '\\0' a; echo; echo tail`,
	);

	const path = result.full_output_path!;
	expect(path).toBeDefined();

	try {
		expect(result.output.length).toBe(max_command_output);
		expect(result.omitted).toBeGreaterThan(0);
		expect(result.output.endsWith('a\ntail\n')).toBe(true);
		expect((await stat(path)).mode & 0o077).toBe(0);
		expect(await readFile(path, 'utf8')).toBe(
			`head\n${'a'.repeat(size)}\ntail\n`,
		);
	} finally {
		await rm(path, { force: true });
	}
});

test('the shell inherits credentials and pager settings unless explicitly hidden', async () => {
	const env = {
		EXAMPLE_API_KEY: 'synthetic',
		PARITY_TOKEN: 'fixture',
		SSH_AUTH_SOCK: '/example',
		PAGER: 'less',
	};

	const runner = create_command_runner({ cwd: root, env });

	const result = await runner.run(
		'echo "$EXAMPLE_API_KEY:$PARITY_TOKEN:$PAGER"',
		{
			signal: new AbortController().signal,
			on_output: () => {},
		},
	);

	expect(result.output).toBe('synthetic:fixture:less\n');
	expect(command_env(env, ['ssh_*', '*KEY', '*TOKEN*'])).toEqual({
		PAGER: 'less',
	});
});

test('the runner hides variables from the command and follows an edited list', async () => {
	let hidden = ['*TOKEN*'];

	const runner = create_command_runner({
		cwd: root,
		env: {
			PATH: process.env.PATH,
			MY_TOKEN: 'secret',
			OTHER: 'shown',
		},
		hidden_env: () => hidden,
	});

	const env = () =>
		runner.run('env', {
			timeout_ms: 5000,
			signal: new AbortController().signal,
			on_output: () => {},
		});

	expect((await env()).output).not.toContain('secret');
	expect((await env()).output).toContain('OTHER=shown');
	hidden = ['OTHER'];
	expect((await env()).output).toContain('MY_TOKEN=secret');
	expect((await env()).output).not.toContain('OTHER=shown');
});
