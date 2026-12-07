// Git on the user's machine, for hand-in and hand-back. Nothing here
// touches the user's checkout or index: callers pass GIT_INDEX_FILE for a
// temporary index, and refs are written with plumbing.
import { spawn } from 'node:child_process';

// Commits made in the sandbox: a fixed identity, no signing, no hooks.
export const sandbox_git =
	'git -c user.name=svarness -c user.email=svarness@localhost -c commit.gpgsign=false -c core.hooksPath=/dev/null';

export type GitOptions = {
	input?: Uint8Array | string;
	env?: Record<string, string>;
	signal?: AbortSignal;
};

/** Runs git in `cwd` and resolves to its stdout; throws with its stderr. */
export function run_git(
	cwd: string,
	args: readonly string[],
	options: GitOptions = {},
): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn('git', args, {
			cwd,
			env: { ...process.env, ...options.env },
			stdio: ['pipe', 'pipe', 'pipe'],
			signal: options.signal,
		});

		const out: Buffer[] = [];
		const err: Buffer[] = [];

		child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
		child.once('error', reject);
		child.once('close', (code) => {
			if (code === 0) return resolve(Buffer.concat(out).toString());
			reject(
				new Error(
					`git ${args[0]} failed: ${Buffer.concat(err).toString().trim() || `exit ${code}`}`,
				),
			);
		});
		child.stdin.on('error', () => {
			/* git exited before reading everything; close reports it */
		});
		child.stdin.end(options.input);
	});
}

/** The real path of the repository's top folder. */
export async function repository_top(cwd: string) {
	return (
		await run_git(cwd, ['rev-parse', '--show-toplevel'])
	).trim();
}
