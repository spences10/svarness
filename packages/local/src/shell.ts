// Runs the model's shell commands: `bash -c` (or `sh -c`) in the workspace
// root, in its own process group, with no stdin and a scrubbed environment.
// Stopping (Esc, the turn ending, the timeout) ends the whole group.
import type { CommandResult, CommandRunner } from '@svarness/core';
import { spawn } from 'node:child_process';
import {
	allowlisted,
	default_shell_allowlist,
	policy_command,
} from './command-policy.ts';
import { destructive_reason } from './destructive/rules.ts';
import type { Guardrails } from './guardrails.ts';
import { default_guardrails, type LoadedPolicy } from './policy.ts';
import { command_block } from './rules.ts';
import which from 'which';

// Output kept for the model; the start is dropped first.
export const max_command_output = 1_048_576;

// After SIGTERM, how long the group has before SIGKILL.
const grace_ms = 2000;

// Environment variables that look like secrets. Each entry is a glob on
// the name (`*` any characters), ignoring case. Hidden from commands so
// the model cannot print an API key with `env`.
export const default_hidden_env: readonly string[] = [
	'*TOKEN*',
	'*SECRET*',
	'*PASSWORD*',
	'*PASSWD*',
	'*API_KEY*',
	'*APIKEY*',
	'*_KEY',
	'*CREDENTIAL*',
	'*PRIVATE*',
	'AWS_*',
	'AZURE_*',
	'GOOGLE_APPLICATION_CREDENTIALS',
	'OPENAI_*',
	'ANTHROPIC_*',
	'GEMINI_*',
	'GH_TOKEN',
	'GITHUB_TOKEN',
	'NPM_TOKEN',
	'DATABASE_URL',
	'SVARNESS_*',
];

// Always passed through, whatever the list says: agent sockets let an
// approved `git push` or a signed commit work without exposing a key.
export const kept_env: readonly string[] = [
	'SSH_AUTH_SOCK',
	'SSH_AGENT_PID',
	'GPG_AGENT_INFO',
	'GPG_TTY',
];

// Plain output, no pagers or editors waiting for a terminal.
const command_settings = {
	TERM: 'dumb',
	NO_COLOR: '1',
	PAGER: 'cat',
	GIT_PAGER: 'cat',
	GIT_EDITOR: 'true',
	GIT_TERMINAL_PROMPT: '0',
};

const glob = (entry: string) =>
	new RegExp(
		'^' +
			entry
				.replace(/[\\^$.|+()[\]{}?]/g, '\\$&')
				.replaceAll('*', '.*') +
			'$',
		'i',
	);

// Variable names to values, as a child process takes them.
export type CommandEnv = Record<string, string>;

// The environment a command sees: `source` without hidden names, plus the
// plain-output settings.
export function command_env(
	source: Readonly<Record<string, string | undefined>>,
	hidden: readonly string[] = default_hidden_env,
) {
	const patterns = hidden.map(glob);
	const env: CommandEnv = {};

	for (const [name, value] of Object.entries(source)) {
		if (value === undefined) continue;

		if (
			kept_env.includes(name) ||
			!patterns.some((pattern) => pattern.test(name))
		)
			env[name] = value;
	}

	Object.assign(env, command_settings);

	return env;
}

// The default list plus `entries`; `!name` removes a default.
export function merge_list(
	defaults: readonly string[],
	entries: readonly string[],
) {
	const list = new Set(defaults);

	for (const entry of entries) {
		if (entry.startsWith('!')) list.delete(entry.slice(1).trim());
		else list.add(entry);
	}

	return [...list];
}

const shell = () =>
	which.sync('bash', { nothrow: true }) ?? '/bin/sh';

export function run_shell(
	cwd: string,
	command: string,
	options: {
		timeout_ms: number;
		signal: AbortSignal;
		env: Record<string, string>;
		on_output?: (text: string) => void;
	},
): Promise<CommandResult> {
	const { signal, timeout_ms, env, on_output } = options;

	return new Promise((resolve, reject) => {
		signal.throwIfAborted();
		const group = process.platform !== 'win32';

		const child = spawn(shell(), ['-c', command], {
			cwd,
			env,
			stdio: ['ignore', 'pipe', 'pipe'],
			detached: group,
		});

		const kill = (name: NodeJS.Signals) => {
			try {
				if (group && child.pid) process.kill(-child.pid, name);
				else child.kill(name);
			} catch {
				/* the group has already gone */
			}
		};

		let timed_out = false,
			force: ReturnType<typeof setTimeout> | undefined;

		const stop = () => {
			kill('SIGTERM');
			force ??= setTimeout(() => kill('SIGKILL'), grace_ms);
		};

		const timer = setTimeout(() => {
			timed_out = true;
			stop();
		}, timeout_ms);

		signal.addEventListener('abort', stop, { once: true });

		let output = '',
			omitted = 0;

		const append = (chunk: string) => {
			output += chunk;
			on_output?.(chunk);

			if (output.length > max_command_output) {
				omitted += output.length - max_command_output;
				output = output.slice(-max_command_output);
			}
		};

		for (const stream of [child.stdout, child.stderr])
			stream.setEncoding('utf8').on('data', append);

		// Background jobs keep the pipes open: once the shell exits, end
		// what is left of its group so the command finishes.
		child.once('exit', () => kill('SIGKILL'));
		child.once('error', (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.once('close', (code) => {
			clearTimeout(timer);
			clearTimeout(force);
			signal.removeEventListener('abort', stop);
			resolve({ exit_code: code, timed_out, output, omitted });
		});
	});
}

export type CommandRunnerOptions = {
	// The real workspace root.
	cwd: string;
	// Read on every call, so they follow the settings.
	guardrails?: () => Guardrails;
	allowlist?: () => readonly string[];
	// The policy whose coding rules a command is checked against.
	// Absent: no rules.
	policy?: () => LoadedPolicy;
	hidden_env?: () => readonly string[];
	env?: Readonly<Record<string, string | undefined>>;
};

export function create_command_runner(
	options: CommandRunnerOptions,
): CommandRunner {
	const { cwd } = options;
	const policy = options.guardrails ?? default_guardrails;

	const allowlist =
		options.allowlist ?? (() => default_shell_allowlist);

	const hidden = options.hidden_env ?? (() => default_hidden_env);

	return {
		cwd,
		allowlisted: (command) =>
			allowlisted(command, allowlist(), cwd, policy()),
		...(options.policy && { blocked: command_block(options.policy) }),
		always_review: policy_command,
		destructive: (command) => destructive_reason(command, cwd),
		run: (command, { timeout_ms, signal, on_output }) =>
			run_shell(cwd, command, {
				timeout_ms,
				signal,
				on_output,
				env: command_env(options.env ?? process.env, hidden()),
			}),
	};
}
