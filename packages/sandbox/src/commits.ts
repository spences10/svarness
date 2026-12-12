import { git_identity, identity_args } from '@svarness/local';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run_git } from './git.ts';

/** An unresolved ref is not necessarily absent (see recovery in agent-workspace.ts). */
export function commit_of(top: string, ref: string) {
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

/** Stage in a temporary index and return the parent if the tree is unchanged. */
export async function commit_index(
	top: string,
	parent: string,
	message: string,
	stage: (env: Record<string, string>) => Promise<void>,
	signal?: AbortSignal,
) {
	await using folder = await mkdtempDisposable(
		join(tmpdir(), 'svarness-index-'),
	);

	const env = { GIT_INDEX_FILE: join(folder.path, 'index') };

	await run_git(top, ['read-tree', parent], { env, signal });
	await stage(env);
	const tree = (await run_git(top, ['write-tree'], { env })).trim();

	const original = (
		await run_git(top, ['rev-parse', `${parent}^{tree}`])
	).trim();

	if (tree === original) return parent;

	const author = identity_args(await git_identity(top));

	const commit = await run_git(
		top,
		[...author, 'commit-tree', tree, '-p', parent, '-m', message],
		{ signal },
	);

	return commit.trim();
}
