import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	allowlisted,
	command_env,
	create_command_runner,
	create_guardrails,
	default_shell_allowlist,
	max_command_output,
	merge_list,
	run_shell,
} from './index';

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

const until = async (check: () => boolean, ms = 3000) => {
	const end = Date.now() + ms;

	while (!check() && Date.now() < end)
		await new Promise((r) => setTimeout(r, 20));

	return check();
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
	expect(await until(() => !alive(pids[0]))).toBe(true);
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
	expect(await until(() => !alive(pids[0]))).toBe(true);
});

test('background jobs end with the command instead of holding it open', async () => {
	const started = Date.now();
	const result = await run('sleep 30 & echo $!');
	const pid = Number(result.output.trim());

	expect(Date.now() - started).toBeLessThan(5000);
	expect(await until(() => !alive(pid))).toBe(true);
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

test('allowlisted plain commands may skip review', () => {
	const policy = create_guardrails();

	const ok = (command: string) =>
		allowlisted(command, default_shell_allowlist, root, policy);

	for (const command of [
		'git status',
		'git status --short',
		'git diff src',
		'git log --oneline -5 HEAD~3',
		'git show HEAD:src/a.ts',
		'ls -la src',
		'pwd',
	])
		expect([command, ok(command)]).toEqual([command, true]);
});

test('shell syntax, other commands and unsafe paths are never allowlisted', async () => {
	const policy = create_guardrails();
	await symlink('/etc', join(root, 'link'));

	const ok = (command: string) =>
		allowlisted(command, default_shell_allowlist, root, policy);

	for (const command of [
		'git stash',
		'gitk',
		'lsof',
		'git status; rm -rf src',
		'git status && touch x',
		'git status || touch x',
		'git status | sh',
		'git status & touch x',
		'git status\ntouch x',
		'git status > out.txt',
		'ls < /etc/passwd',
		'ls $(touch x)',
		'ls `touch x`',
		'ls $HOME',
		'ls "src"',
		"ls 'src'",
		'ls \\src',
		'ls src/*',
		'ls ~',
		'ls ~/.ssh',
		'ls --color=~/x',
		'ls /etc',
		'ls ../',
		'ls link',
		'ls .env',
		'ls .git',
		'git show HEAD:.env',
		'git diff --output=x',
		'git diff --ext-diff',
		'git log --textconv',
		'git -c core.pager=sh status',
		'FOO=1 git status',
		'ls\tsrc',
	])
		expect([command, ok(command)]).toEqual([command, false]);
});

test('the allowlist is the user setting', () => {
	const policy = create_guardrails();

	const list = merge_list(default_shell_allowlist, [
		'bun test',
		'!ls',
	]);

	expect(allowlisted('bun test src', list, root, policy)).toBe(true);
	expect(allowlisted('ls', list, root, policy)).toBe(false);
	expect(allowlisted('bun install', list, root, policy)).toBe(false);
});
