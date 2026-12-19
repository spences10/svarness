import { spawn, type ChildProcessEventMap } from 'node:child_process';

export function spawn_child(
	command: string,
	args: readonly string[],
	options: {
		cwd: string;
		env?: NodeJS.ProcessEnv;
		signal?: AbortSignal;
		stop_errors: 'ignore' | 'report';
	},
) {
	const { cwd, env, signal, stop_errors } = options;
	const group = process.platform !== 'win32';

	const child = spawn(command, args, {
		cwd,
		env,
		stdio: ['ignore', 'pipe', 'pipe'],
		detached: group,
	});

	const stop = () => {
		if (!child.pid && stop_errors === 'report') return;

		try {
			if (group && child.pid) process.kill(-child.pid, 'SIGKILL');
			else child.kill('SIGKILL');
		} catch (error) {
			if (stop_errors === 'ignore') return;

			if (
				error instanceof Error &&
				'code' in error &&
				error.code === 'ESRCH'
			)
				return;
			throw error;
		}
	};

	signal?.addEventListener('abort', stop, { once: true });
	const streams = [child.stdout, child.stderr];

	for (const stream of streams) stream.setEncoding('utf8');

	const closed = new Promise<ChildProcessEventMap['close']>(
		(resolve, reject) => {
			child.once('error', reject);
			child.once('close', (...status) => resolve(status));
		},
	).finally(() => signal?.removeEventListener('abort', stop));

	return { child, streams, stop, closed };
}
