import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { run_git } from '../git.ts';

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
