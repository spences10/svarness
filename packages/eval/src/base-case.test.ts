import { afterAll, expect, test } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import {
	mkdir,
	mkdtemp,
	readFile,
	realpath,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load_cases } from './cases.ts';
import { run_attempt, repo_tokens } from './run.ts';
import { scripted_source } from './scripted.ts';
import { done, writes } from './solutions.ts';

const scratch = await realpath(
	await mkdtemp(join(tmpdir(), 'svarness-base-case-')),
);

afterAll(() => rm(scratch, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) =>
	execFileSync(
		'git',
		['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
		{ cwd, encoding: 'utf8' },
	).trim();

// A repository whose first commit says `old` and a later one `later`.
const repo = await (async () => {
	const root = join(scratch, 'project');
	await mkdir(root);
	git(root, 'init', '-q');
	await writeFile(join(root, 'answer.txt'), 'old\n');
	git(root, 'add', '.');
	git(root, 'commit', '-qm', 'first');
	const first = git(root, 'rev-parse', 'HEAD');
	await writeFile(join(root, 'answer.txt'), 'later\n');
	git(root, 'commit', '-qam', 'second');

	return { root, first };
})();

const says = (text: string) => ({
	name: `says ${text}`,
	argv: [
		process.execPath,
		'{checks}/file-text.js',
		'answer.txt',
		'--has',
		text,
	],
});

type CaseBody = {
	prompt: string;
	base?: { commit: string; patch?: string };
	setup?: string[][];
	checks?: { name: string; argv: string[] }[];
};

async function cases_dir(
	cases: Record<string, CaseBody>,
	files: Record<string, string> = {},
) {
	const root = await mkdtemp(join(scratch, 'cases-'));

	for (const [name, body] of Object.entries(cases)) {
		await mkdir(join(root, name), { recursive: true });

		await writeFile(
			join(root, name, 'case.json'),
			JSON.stringify(body),
		);
	}

	for (const [path, text] of Object.entries(files)) {
		await mkdir(join(root, path, '..'), { recursive: true });
		await writeFile(join(root, path), text);
	}

	return root;
}

const options = {
	rounds: 5,
	timeout_ms: 60_000,
	repo: repo.root,
	tokens: repo_tokens,
};

const writer = (text: string) =>
	scripted_source('script/write', [
		writes(['answer.txt', `${text}\n`]),
		done,
	]);

test('a base case starts from the commit, passes when the model changes the file, fails when it does not', async () => {
	const root = await cases_dir({
		change: {
			prompt: 'Say new.',
			base: { commit: repo.first },
			checks: [says('new'), says('old')],
		},
	});

	const [eval_case] = await load_cases(root);

	const good = await run_attempt(
		eval_case!,
		1,
		writer('new'),
		options,
	);

	// The file started as `old` from the first commit, not `later` from HEAD.
	const bare = await run_attempt(
		eval_case!,
		1,
		scripted_source('script/bare', [done]),
		options,
	);

	expect(good.error).toBeUndefined();

	expect(
		good.checks.map((check) => [check.name, check.passed]),
	).toEqual([
		['says new', true],
		['says old', false],
	]);
	expect(good.passed).toBe(false);
	expect(bare.error).toBeUndefined();
	expect(bare.checks.map((check) => check.passed)).toEqual([
		false,
		true,
	]);
	// No worktree is left in the project's repository.
	expect(git(repo.root, 'worktree', 'list').split('\n')).toHaveLength(
		1,
	);
	expect(await readFile(join(repo.root, 'answer.txt'), 'utf8')).toBe(
		'later\n',
	);
});

test('a base case applies its patch before the turn', async () => {
	const root = await cases_dir(
		{
			patched: {
				prompt: 'Leave it.',
				base: { commit: repo.first, patch: 'start.patch' },
				checks: [says('patched')],
			},
		},
		{
			'patched/start.patch':
				'--- a/answer.txt\n+++ b/answer.txt\n@@ -1 +1 @@\n-old\n+patched\n',
		},
	);

	const [eval_case] = await load_cases(root);

	const record = await run_attempt(
		eval_case!,
		1,
		scripted_source('script/bare', [done]),
		options,
	);

	expect(record.error).toBeUndefined();
	expect(record.passed).toBe(true);
});

test('a commit the repository lacks fails that case with an error, not the other cases', async () => {
	const root = await cases_dir({
		missing: {
			prompt: 'x',
			base: { commit: '0'.repeat(40) },
			checks: [says('new')],
		},
		present: {
			prompt: 'x',
			base: { commit: repo.first },
			checks: [says('new')],
		},
	});

	const [missing, present] = await load_cases(root);

	const failed = await run_attempt(
		missing!,
		1,
		writer('new'),
		options,
	);

	const passed = await run_attempt(
		present!,
		1,
		writer('new'),
		options,
	);

	expect(failed.error).toContain('Checkout failed');
	expect(failed.passed).toBe(false);
	expect(passed.passed).toBe(true);
});

test('a case with both fixture/ and base, or neither, does not load', async () => {
	const both = await cases_dir(
		{
			both: {
				prompt: 'x',
				base: { commit: repo.first },
				checks: [says('new')],
			},
		},
		{ 'both/fixture/answer.txt': 'old\n' },
	);

	await expect(load_cases(both)).rejects.toThrow(
		'both: has both fixture/ and "base"',
	);

	const neither = await cases_dir({
		neither: { prompt: 'x', checks: [says('new')] },
	});

	await expect(load_cases(neither)).rejects.toThrow(
		'neither: has no fixture/ and no "base"',
	);
});

test('a base commit may not read as a git option', async () => {
	const root = await cases_dir({
		option: {
			prompt: 'x',
			base: { commit: '--detach' },
			checks: [says('new')],
		},
	});

	await expect(load_cases(root)).rejects.toThrow('option/case.json');
});

test('defaults.json setup runs before each case setup', async () => {
	const append = (text: string) => [
		process.execPath,
		'-e',
		`require('node:fs').appendFileSync('order.txt', '${text}\\n')`,
	];

	const root = await cases_dir(
		{
			ordered: {
				prompt: 'x',
				base: { commit: repo.first },
				setup: [append('case')],
				checks: [
					{
						name: 'order',
						argv: [
							process.execPath,
							'-e',
							`process.exit(require('node:fs').readFileSync('order.txt', 'utf8') === 'default\\ncase\\n' ? 0 : 1)`,
						],
					},
				],
			},
		},
		{
			'defaults.json': JSON.stringify({ setup: [append('default')] }),
		},
	);

	const [eval_case] = await load_cases(root);

	expect(eval_case!.setup.map((argv) => argv.at(-1))).toEqual([
		"require('node:fs').appendFileSync('order.txt', 'default\\n')",
		"require('node:fs').appendFileSync('order.txt', 'case\\n')",
	]);

	const record = await run_attempt(
		eval_case!,
		1,
		scripted_source('script/bare', [done]),
		options,
	);

	expect(record.error).toBeUndefined();
	expect(record.passed).toBe(true);
});

test('a project in a subfolder of the repository runs its turn, setup and checks in that subfolder', async () => {
	const root = join(scratch, 'mono');
	await mkdir(join(root, 'apps', 'site'), { recursive: true });
	git(root, 'init', '-q');
	await writeFile(join(root, 'apps', 'site', 'answer.txt'), 'old\n');
	await writeFile(join(root, 'top.txt'), 'top\n');
	git(root, 'add', '.');
	git(root, 'commit', '-qm', 'first');
	const commit = git(root, 'rev-parse', 'HEAD');

	const cases = await cases_dir({
		sub: {
			prompt: 'Say new.',
			base: { commit },
			setup: [
				[
					process.execPath,
					'-e',
					"require('node:fs').writeFileSync('setup.txt','x')",
				],
			],
			checks: [
				says('new'),
				{
					name: 'set up in the subfolder',
					argv: [
						process.execPath,
						'-e',
						"require('node:fs').statSync('setup.txt')",
					],
				},
				{
					name: 'repository root is above',
					argv: [
						process.execPath,
						'-e',
						"require('node:fs').statSync('../../top.txt')",
					],
				},
			],
		},
	});

	const [eval_case] = await load_cases(cases);

	const record = await run_attempt(eval_case!, 1, writer('new'), {
		...options,
		repo: join(root, 'apps', 'site'),
	});

	expect(record.error).toBeUndefined();
	expect(record.passed).toBe(true);
	expect(git(root, 'worktree', 'list').split('\n')).toHaveLength(1);
});
