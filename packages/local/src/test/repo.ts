import { execFileSync } from 'node:child_process';
import {
	mkdtempDisposableSync,
	realpathSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vite-plus/test';

export function test_git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 't',
			GIT_AUTHOR_EMAIL: 't@t',
			GIT_COMMITTER_NAME: 't',
			GIT_COMMITTER_EMAIL: 't@t',
		},
	});
}

export function temp_folder() {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'svarness-git-'));
	onTestFinished(() => dir.remove());

	return realpathSync(dir.path);
}

export function git_repo(files: Record<string, string>) {
	const repo = temp_folder();
	test_git(repo, 'init', '-q', '-b', 'main');

	for (const [name, text] of Object.entries(files))
		writeFileSync(join(repo, name), text);
	test_git(repo, 'add', '.');
	test_git(repo, 'commit', '-q', '-m', 'first');

	return { repo, data: temp_folder() };
}
