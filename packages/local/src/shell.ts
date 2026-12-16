import type { CommandResult, CommandRunner } from '@svarness/domain';
import { spawn } from 'node:child_process';
import which from 'which';

export const max_command_output = 1_048_576;

const grace_ms = 2000;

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

export const kept_env: readonly string[] = [
	'SSH_AUTH_SOCK',
	'SSH_AGENT_PID',
	'GPG_AGENT_INFO',
	'GPG_TTY',
];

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

export type CommandEnv = Record<string, string>;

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
			} catch {}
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
	cwd: string;
	hidden_env?: () => readonly string[];
	env?: Readonly<Record<string, string | undefined>>;
};

export function create_command_runner(
	options: CommandRunnerOptions,
): CommandRunner {
	const { cwd } = options;
	const hidden = options.hidden_env ?? (() => default_hidden_env);

	return {
		cwd,
		run: (command, { timeout_ms, signal, on_output }) =>
			run_shell(cwd, command, {
				timeout_ms,
				signal,
				on_output,
				env: command_env(options.env ?? process.env, hidden()),
			}),
	};
}
