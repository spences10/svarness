import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { run_git, type GitHelpers } from '../git.ts';

export const git_helpers: GitHelpers = {
	inside: (path, root) =>
		path === root || path.startsWith(root + sep),
	async git_identity(repo) {
		return {
			name: (await run_git(repo, ['config', 'user.name'])).trim(),
			email: (await run_git(repo, ['config', 'user.email'])).trim(),
			args: [],
		};
	},
};

export async function put(
	repo: string,
	path: string,
	text: string | Buffer,
) {
	const file = join(repo, path);
	await mkdir(dirname(file), { recursive: true });
	await writeFile(file, text);
}

export async function init_repo(repo: string, branch = 'main') {
	await mkdir(repo, { recursive: true });
	await run_git(repo, ['init', '-q', '-b', branch]);

	for (const [key, value] of [
		['user.name', 'Test'],
		['user.email', 'test@example.com'],
		['commit.gpgsign', 'false'],
		['core.hooksPath', '/dev/null'],
	])
		await run_git(repo, ['config', key, value]);
}
