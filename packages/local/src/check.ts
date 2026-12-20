import type { CheckResult } from '@svarness/domain';
import { spawn_child, workspace_env } from './child-process.ts';

export function describe_command(argv: readonly string[]) {
	return argv
		.map((arg) =>
			/^[\w./:=@-]+$/.test(arg) ? arg : JSON.stringify(arg),
		)
		.join(' ');
}

export async function run_check(
	cwd: string,
	argv: readonly string[],
	signal?: AbortSignal,
	env?: Readonly<Record<string, string>>,
): Promise<CheckResult> {
	signal?.throwIfAborted();

	if (!argv[0]) throw new Error('No check command supplied.');

	const { streams, closed } = spawn_child(argv[0], argv.slice(1), {
		cwd,
		env: workspace_env(env),
		signal,
		stop_errors: 'report',
	});

	let output = '',
		truncated = false;

	const append = (chunk: string) => {
		output += chunk;

		if (output.length > 32_768) {
			output = output.slice(-32_768);
			truncated = true;
		}
	};

	for (const stream of streams) stream.on('data', append);
	const [code, killed_by] = await closed;

	if (killed_by) append(`\nTerminated by ${killed_by}.`);

	return {
		command: describe_command(argv),
		exitCode: code,
		output: (truncated ? '[earlier output omitted]\n' : '') + output,
	};
}
