import { spawn } from 'node:child_process';

// Git's own variables would point it at another repository.
const git_repository_vars = new Set([
	'GIT_DIR',
	'GIT_WORK_TREE',
	'GIT_INDEX_FILE',
	'GIT_COMMON_DIR',
]);

/** Runs git in `cwd` and returns its stdout; rejects with its stderr. */
export function git_output(
	cwd: string,
	args: readonly string[],
	options: {
		// Set over the process environment, such as `GIT_INDEX_FILE`.
		env?: Readonly<Record<string, string>>;
		input?: string | Buffer;
		// `check-ignore` exits 1 when none of the paths are ignored.
		allow_no_match?: boolean;
	} = {},
): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const child = spawn('git', args, {
			cwd,
			env: {
				...Object.fromEntries(
					Object.entries(process.env).filter(
						([key]) => !git_repository_vars.has(key),
					),
				),
				GIT_TERMINAL_PROMPT: '0',
				...options.env,
			},
			stdio: ['pipe', 'pipe', 'pipe'],
		});

		const out: Buffer[] = [];
		const err: Buffer[] = [];
		child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
		child.once('error', reject);

		child.once('close', (code) =>
			code === 0 || (options.allow_no_match && code === 1)
				? resolve(Buffer.concat(out))
				: reject(
						new Error(
							Buffer.concat(err).toString('utf8').trim() ||
								`git ${args[0]} exited with ${code}`,
						),
					),
		);

		// A command that never reads its input closes the pipe early.
		child.stdin.on('error', () => undefined);
		child.stdin.end(options.input);
	});
}
