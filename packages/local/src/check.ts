import type { CheckResult } from '@svarness/core';
import { spawn } from 'node:child_process';

// Display only. Execution uses argv directly, never a shell string.
export function describe_command(argv: readonly string[]) {
	return argv
		.map((arg) =>
			/^[\w./:=@-]+$/.test(arg) ? arg : JSON.stringify(arg),
		)
		.join(' ');
}

export function run_check(
	cwd: string,
	argv: readonly string[],
	signal?: AbortSignal,
	// Merged over the process environment for this command only.
	env?: Readonly<Record<string, string>>,
): Promise<CheckResult> {
	return new Promise((resolve, reject) => {
		signal?.throwIfAborted();

		if (!argv[0]) throw new Error('No check command supplied.');

		// Only isolate a group when we can stop it. Otherwise keep the
		// child in the foreground group so Ctrl-C reaches it too.
		const group = !!signal && process.platform !== 'win32';

		const child = spawn(argv[0], argv.slice(1), {
			cwd,
			...(env && { env: { ...process.env, ...env } }),
			stdio: ['ignore', 'pipe', 'pipe'],
			detached: group,
		});

		const stop = () => {
			if (!child.pid) return;

			try {
				if (group) process.kill(-child.pid, 'SIGKILL');
				else child.kill('SIGKILL');
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'ESRCH')
					throw error;
			}
		};

		signal?.addEventListener('abort', stop, { once: true });

		let output = '',
			truncated = false;

		const append = (chunk: string) => {
			output += chunk;

			if (output.length > 32_768) {
				output = output.slice(-32_768);
				truncated = true;
			}
		};

		for (const stream of [child.stdout, child.stderr])
			stream.setEncoding('utf8').on('data', append);
		child.once('error', reject);
		child.once('close', (code, killed_by) => {
			signal?.removeEventListener('abort', stop);

			if (killed_by) append(`\nTerminated by ${killed_by}.`);
			resolve({
				command: describe_command(argv),
				exitCode: code,
				output:
					(truncated ? '[earlier output omitted]\n' : '') + output,
			});
		});
	});
}
