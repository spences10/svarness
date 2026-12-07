// The model's shell commands in a sandbox: the `CommandRunner` a
// Conversation takes, run in the sandbox's root. Nothing here asks for
// review (no `always_review`, no `destructive`, every command counts as
// allowlisted): commands cannot reach the user's machine, and the agent's
// work is reviewed once, as a branch (hand-back.ts).
import type { CommandRunner } from '@svarness/core';
import { max_command_output } from '@svarness/local';
import { quote } from './files';
import type { Sandbox } from './types';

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
