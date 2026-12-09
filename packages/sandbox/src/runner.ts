// The model's shell commands in a sandbox: the `CommandRunner` a
// Conversation takes, run in the sandbox's root. Nothing here asks for
// review (no `always_review`, no `destructive`, every command counts as
// allowlisted): commands cannot reach the user's machine, and the agent's
// work is reviewed once, as a branch (hand-back.ts).
import type { Checker, CommandRunner } from '@svarness/core';
import {
	describe_command,
	max_command_output,
} from '@svarness/local';
import { quote } from './files.ts';
import type { Sandbox } from './types.ts';

export type SandboxRunnerOptions = {
	// Why a coding rule stops the command (CommandRunner.blocked).
	blocked?: (command: string) => string | undefined;
};

// bash when the sandbox has it, as on the user's machine; stdout and
// stderr in one stream, in the order they were written.
const shell_command = (command: string) =>
	`s=$(command -v bash || echo sh); exec "$s" -c ${quote(command)} 2>&1 < /dev/null`;

export function create_sandbox_runner(
	sandbox: Sandbox,
	options: SandboxRunnerOptions = {},
): CommandRunner {
	return {
		cwd: sandbox.root,
		allowlisted: () => true,
		...(options.blocked && { blocked: options.blocked }),
		async run(command, { timeout_ms, signal, on_output }) {
			let streamed = false;

			const result = await sandbox.shell(shell_command(command), {
				signal,
				timeout_ms,
				on_output: (text) => {
					streamed = true;
					on_output(text);
				},
			});

			const text = result.stdout + result.stderr;

			if (!streamed && text) on_output(text);
			const omitted = Math.max(0, text.length - max_command_output);

			return {
				exit_code: result.exit_code,
				timed_out: result.timed_out,
				output: text.slice(omitted),
				omitted,
			};
		},
	};
}

// The most check output kept, as on the user's machine
// (packages/local/src/check.ts).
const max_check_output = 32_768;

/** The end-of-turn check, run in the sandbox's root. */
export function create_sandbox_checker(sandbox: Sandbox): Checker {
	return async (argv, signal) => {
		if (!argv[0]) throw new Error('No check command supplied.');

		const result = await sandbox.shell(
			`${argv.map(quote).join(' ')} 2>&1 < /dev/null`,
			{ signal },
		);

		const text = result.stdout + result.stderr;
		const cut = text.length > max_check_output;

		return {
			command: describe_command(argv),
			exitCode: result.exit_code,
			output:
				(cut ? '[earlier output omitted]\n' : '') +
				text.slice(-max_check_output),
		};
	};
}
