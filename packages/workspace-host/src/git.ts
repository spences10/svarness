import { execFile, type ExecFileException } from 'node:child_process';

// Git's own variables would point it at another repository or index.
const repository_vars = new Set([
	'GIT_DIR',
	'GIT_WORK_TREE',
	'GIT_INDEX_FILE',
	'GIT_COMMON_DIR',
]);

export function git_env(
	overrides?: Readonly<Record<string, string>>,
) {
	return {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				([key]) => !repository_vars.has(key),
			),
		),
		GIT_TERMINAL_PROMPT: '0',
		...overrides,
	};
}

export type GitOptions = {
	// Explicit overrides, including temporary indexes, win after cleanup.
	env?: Readonly<Record<string, string>>;
	input?: Uint8Array | string;
	signal?: AbortSignal;
	max_buffer?: number;
	timeout_ms?: number;
	failure?: (stderr: string, error: ExecFileException) => string;
};

/** Run git without a shell. Keep stdout as bytes for patches and blobs. */
export function git_output(
	cwd: string,
	args: readonly string[],
	options: GitOptions = {},
): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const child = execFile(
			'git',
			args,
			{
				cwd,
				env: git_env(options.env),
				encoding: 'buffer',
				signal: options.signal,
				maxBuffer: options.max_buffer ?? Infinity,
				timeout: options.timeout_ms,
			},
			(error, stdout, stderr) => {
				if (!error) return resolve(stdout);

				// Only a Git exit or signal needs command-specific wording.
				if (!Number.isInteger(error.code) && !error.signal)
					return reject(error);
				const detail = stderr.toString().trim();
				reject(
					new Error(
						options.failure?.(detail, error) ??
							(detail || `git ${args[0]} exited with ${error.code}`),
					),
				);
			},
		);

		// Git may close the pipe early; its exit reports the failure.
		child.stdin?.on('error', () => undefined);
		child.stdin?.end(options.input);
	});
}
