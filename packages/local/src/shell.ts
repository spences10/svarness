import type { CommandResult, CommandRunner } from '@svarness/domain';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import which from 'which';

export const max_command_output = 1_048_576;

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
	hidden: readonly string[] = [],
) {
	const patterns = hidden.map(glob);
	const env: CommandEnv = {};

	for (const [name, value] of Object.entries(source)) {
		if (
			value !== undefined &&
			!patterns.some((pattern) => pattern.test(name))
		)
			env[name] = value;
	}

	return env;
}

const shell = () =>
	which.sync('bash', { nothrow: true }) ?? '/bin/sh';

function output_file(streams: Readable[]) {
	const path = join(tmpdir(), `svarness-shell-${randomUUID()}.log`);
	const file = createWriteStream(path, { flags: 'wx', mode: 0o600 });
	let opened = false;
	file.once('open', () => (opened = true));

	const resume = () => {
		for (const stream of streams) stream.resume();
	};

	file.on('drain', resume);

	const saved = finished(file).then(
		() => ({ full_output_path: path }),
		async (error: Error) => {
			resume();

			if (opened) await rm(path, { force: true }).catch(() => {});

			return { full_output_error: error.message };
		},
	);

	return {
		write(text: string) {
			if (file.writable && !file.write(text))
				for (const stream of streams) stream.pause();
		},
		close() {
			file.end();

			return saved;
		},
	};
}

// After shell exit a background job can hold the pipes open indefinitely.
// Drain active writers, then release quiet pipes without killing the group.
function collect_output(
	streams: Readable[],
	on_output?: (text: string) => void,
) {
	let idle: ReturnType<typeof setTimeout> | undefined;
	let file: ReturnType<typeof output_file> | undefined;
	let output = '';
	let length = 0;

	const append = (chunk: string) => {
		idle?.refresh();
		length += chunk.length;
		output += chunk;

		if (file) file.write(chunk);
		else if (length > max_command_output) {
			file = output_file(streams);
			file.write(output);
		}

		if (output.length > 2 * max_command_output)
			output = output.slice(-max_command_output);
		on_output?.(chunk);
	};

	for (const stream of streams)
		stream.setEncoding('utf8').on('data', append);

	return {
		exited: () => {
			idle = setTimeout(() => {
				if (streams.some((stream) => stream.isPaused()))
					return idle?.refresh();

				for (const stream of streams) stream.destroy();
			}, 100);
		},
		async finish() {
			clearTimeout(idle);
			const tail = output.slice(-max_command_output);

			return {
				output: tail,
				omitted: length - tail.length,
				...(await file?.close()),
			};
		},
	};
}

export async function run_shell(
	cwd: string,
	command: string,
	options: {
		timeout_ms?: number;
		signal: AbortSignal;
		env: Record<string, string>;
		on_output?: (text: string) => void;
	},
): Promise<CommandResult> {
	const { signal, timeout_ms, env, on_output } = options;
	signal.throwIfAborted();
	const group = process.platform !== 'win32';

	const child = spawn(shell(), ['-c', command], {
		cwd,
		env,
		stdio: ['ignore', 'pipe', 'pipe'],
		detached: group,
	});

	const stop = () => {
		try {
			if (group && child.pid) process.kill(-child.pid, 'SIGKILL');
			else child.kill('SIGKILL');
		} catch {}
	};

	let timed_out = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	if (timeout_ms !== undefined)
		timer = setTimeout(() => {
			timed_out = true;
			stop();
		}, timeout_ms);

	signal.addEventListener('abort', stop, { once: true });

	const output = collect_output(
		[child.stdout, child.stderr],
		on_output,
	);

	let exit_code: number | null;

	try {
		exit_code = await new Promise((resolve, reject) => {
			child.once('exit', output.exited);
			child.once('error', reject);
			child.once('close', resolve);
		});
	} finally {
		clearTimeout(timer);
		signal.removeEventListener('abort', stop);
	}

	return { exit_code, timed_out, ...(await output.finish()) };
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

	return {
		cwd,
		run: (command, options_for_run) =>
			run_shell(cwd, command, {
				...options_for_run,
				env: command_env(
					options.env ?? process.env,
					options.hidden_env?.(),
				),
			}),
	};
}
