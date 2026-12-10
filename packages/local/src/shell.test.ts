import { until } from '@svarness/test-support';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	command_env,
	create_command_runner,
	max_command_output,
	merge_list,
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
	timeout_ms = 10_000,
	signal = new AbortController().signal,
	on_output?: (text: string) => void,
) =>
	run_shell(root, command, {
		timeout_ms,
		signal,
		env: command_env(process.env),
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

test('background jobs end with the command instead of holding it open', async () => {
	const started = Date.now();
	const result = await run('sleep 30 & echo $!');
	const pid = Number(result.output.trim());

	expect(Date.now() - started).toBeLessThan(5000);
	await until(() => !alive(pid));
});

test('output is bounded to the last part', async () => {
	const result = await run(
		`head -c ${max_command_output + 5000} /dev/zero | tr '\\0' a; echo; echo tail`,
	);

	expect(result.output.length).toBe(max_command_output);
	expect(result.omitted).toBeGreaterThan(0);
	expect(result.output.endsWith('a\ntail\n')).toBe(true);
});

test('secret-looking variables are hidden; agent sockets, session buses and plain-output settings are kept', () => {
	const env = command_env({
		PATH: '/usr/bin',
		HOME: '/home/me',
		OPENAI_API_KEY: 'sk-1',
		ANTHROPIC_API_KEY: 'sk-2',
		GH_TOKEN: 't',
		GITHUB_TOKEN: 't',
		AWS_SECRET_ACCESS_KEY: 'a',
		AWS_PROFILE: 'p',
		DB_PASSWORD: 'p',
		Stripe_Secret: 's',
		SIGNING_KEY: 'k',
		SVARNESS_MODEL: 'x/y',
		DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/bus',
		SSH_AUTH_SOCK: '/run/agent.sock',
		GPG_AGENT_INFO: '/run/gpg',
		PAGER: 'less',
	});

	expect(env).toEqual({
		PATH: '/usr/bin',
		HOME: '/home/me',
		SSH_AUTH_SOCK: '/run/agent.sock',
		GPG_AGENT_INFO: '/run/gpg',
		DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/bus',
		TERM: 'dumb',
		NO_COLOR: '1',
		PAGER: 'cat',
		GIT_PAGER: 'cat',
		GIT_EDITOR: 'true',
		GIT_TERMINAL_PROMPT: '0',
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
	hidden = merge_list(['*TOKEN*', 'OTHER'], ['!*TOKEN*']);
	expect((await env()).output).toContain('MY_TOKEN=secret');
	expect((await env()).output).not.toContain('OTHER=shown');
});
