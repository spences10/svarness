import type { SandboxRemote } from '@svarness/domain/extension-sandbox';
import type { CommandRunner } from '@svarness/domain';
import { max_command_output } from '@svarness/local';

const shell_command =
	's=$(command -v bash || echo sh); exec "$s" -c "$1" 2>&1 < /dev/null';

export function create_sandbox_runner(
	sandbox: SandboxRemote,
): CommandRunner {
	return {
		cwd: sandbox.root,
		async run(command, { timeout_ms, signal, on_output }) {
			let streamed = false;

			const result = await sandbox.script(shell_command, [command], {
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
