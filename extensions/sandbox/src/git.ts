import { spawn } from 'node:child_process';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExtensionApi } from 'svarness';

export type GitHelpers = Pick<
	ExtensionApi['helpers'],
	'git_identity' | 'inside'
>;

export const sandbox_git =
	'git -c commit.gpgsign=false -c core.hooksPath=/dev/null';

export type GitOptions = {
	input?: Uint8Array | string;
	env?: Record<string, string>;
	signal?: AbortSignal;
};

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
		child.stdin.on('error', () => {});
		child.stdin.end(options.input);
	});
}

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

export async function commit_index(
	top: string,
	parent: string,
	message: string,
	author: readonly string[],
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

	const commit = await run_git(
		top,
		[...author, 'commit-tree', tree, '-p', parent, '-m', message],
		{ signal },
	);

	return commit.trim();
}

export async function repository_top(cwd: string) {
	return (
		await run_git(cwd, ['rev-parse', '--show-toplevel'])
	).trim();
}
