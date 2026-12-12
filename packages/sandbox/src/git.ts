// Git on the user's machine, for hand-in and hand-back. Nothing here
// touches the user's checkout or index: callers pass GIT_INDEX_FILE for a
// temporary index, and refs are written with plumbing.
import { git_identity, identity_args } from '@svarness/local';
import { spawn } from 'node:child_process';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Commits made in the sandbox: no signing, no hooks. Who they are by is
// the sandbox repository's user.name and user.email, which the hand-in
// sets from the user's own (git_identity in @svarness/local).
export const sandbox_git =
	'git -c commit.gpgsign=false -c core.hooksPath=/dev/null';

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

/** The commit a ref resolves to, or undefined if Git cannot resolve it. */
export function ref_commit(top: string, ref: string) {
	return run_git(top, [
		'rev-parse',
		'--verify',
		'--quiet',
		`${ref}^{commit}`,
	]).then(
		(sha) => sha.trim(),
		() => undefined,
	);
}

/** Stage in a temporary index and reuse the parent if the tree is unchanged. */
export async function commit_index(
	top: string,
	parent: string,
	message: string,
	stage: (env: Record<'GIT_INDEX_FILE', string>) => Promise<void>,
	signal?: AbortSignal,
) {
	await using folder = await mkdtempDisposable(
		join(tmpdir(), 'svarness-index-'),
	);

	const env = { GIT_INDEX_FILE: join(folder.path, 'index') };

	await run_git(top, ['read-tree', parent], { env, signal });
	await stage(env);

	const tree = (await run_git(top, ['write-tree'], { env })).trim();

	const original = await run_git(top, [
		'rev-parse',
		`${parent}^{tree}`,
	]);

	if (tree === original.trim()) return parent;

	const author = identity_args(await git_identity(top));

	const commit = await run_git(
		top,
		[...author, 'commit-tree', tree, '-p', parent, '-m', message],
		{ signal },
	);

	return commit.trim();
}

/** The real path of the repository's top folder. */
export async function repository_top(cwd: string) {
	return (
		await run_git(cwd, ['rev-parse', '--show-toplevel'])
	).trim();
}
