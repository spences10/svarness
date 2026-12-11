import {
	cases_folder,
	start_patch,
	write_case,
} from '@svarness/eval-case';
import { execFileSync } from 'node:child_process';
import {
	mkdir,
	mkdtemp,
	realpath,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vite-plus/test';
import { load_cases } from './cases.ts';
import { repo_tokens, run_attempt } from './run.ts';
import { scripted_source } from './scripted.ts';
import { done, writes } from './solutions.ts';

const scratch = await realpath(
	await mkdtemp(join(tmpdir(), 'svarness-save-case-')),
);

afterAll(() => rm(scratch, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) =>
	execFileSync(
		'git',
		['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
		{ cwd, encoding: 'utf8' },
	).trim();

const says = (name: string, file: string, text: string) => ({
	name,
	argv: [
		process.execPath,
		'{checks}/file-text.js',
		file,
		'--has',
		text,
	],
});

test('a case saved from a turn on a dirty tree, in a workspace below the repository root, loads and passes a scripted run', async () => {
	const root = join(scratch, 'project');
	const workspace = join(root, 'pkg');
	await mkdir(workspace, { recursive: true });
	git(root, 'init', '-q');
	await writeFile(join(workspace, 'answer.txt'), 'old\n');
	await writeFile(join(workspace, 'user.txt'), 'committed\n');
	git(root, 'add', '-A');
	git(root, 'commit', '-qm', 'first');

	// Before the turn: the user had edited user.txt and made a new file.
	await writeFile(join(workspace, 'user.txt'), 'mine\n');
	await writeFile(join(workspace, 'draft.txt'), 'draft\n');
	// The turn rewrote answer.txt, as the session recorded.
	await writeFile(join(workspace, 'answer.txt'), 'new\n');

	const saved = await start_patch(workspace, [
		{ path: 'answer.txt', before: 'old\n' },
	]);

	const cases = cases_folder(workspace);

	await write_case(
		cases,
		'say-new',
		{
			prompt: 'Make answer.txt say new.',
			base: { commit: saved.commit, patch: 'start.patch' },
			checks: [
				says('says new', 'answer.txt', 'new'),
				says('user edit kept', 'user.txt', 'mine'),
				says('draft kept', 'draft.txt', 'draft'),
			],
		},
		saved.patch,
	);

	const [eval_case] = await load_cases(cases);

	const options = {
		rounds: 5,
		timeout_ms: 60_000,
		repo: workspace,
		tokens: repo_tokens,
	};

	const good = await run_attempt(
		eval_case!,
		1,
		scripted_source('script/write', [
			writes(['answer.txt', 'new\n']),
			done,
		]),
		options,
	);

	const bare = await run_attempt(
		eval_case!,
		1,
		scripted_source('script/bare', [done]),
		options,
	);

	expect(good.error).toBeUndefined();
	expect(good.passed).toBe(true);
	// The starting files are the ones the turn began with.
	expect(bare.checks.map((check) => check.passed)).toEqual([
		false,
		true,
		true,
	]);
});

test('a case saved with no check does not load until one is added', async () => {
	const root = join(scratch, 'bare-project');
	await mkdir(root);
	git(root, 'init', '-q');
	await writeFile(join(root, 'a.txt'), 'a\n');
	git(root, 'add', '-A');
	git(root, 'commit', '-qm', 'first');
	const saved = await start_patch(root, []);
	const cases = cases_folder(root);

	await write_case(cases, 'later', {
		prompt: 'Do it.',
		base: { commit: saved.commit },
		checks: [],
	});

	await expect(load_cases(cases)).rejects.toThrow('later/case.json');
});
