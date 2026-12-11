import { afterAll, expect, test } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundled_checks_dir } from './command.ts';
import { run_eval, type EvalDefaults } from './eval-command.ts';
import { cases_trust_problem } from './eval-trust.ts';
import { results_schema } from './results.ts';
import { repo_tokens } from './run.ts';
import { scripted_source } from './scripted.ts';
import { done, writes } from './solutions.ts';
import * as v from 'valibot';

const scratch = await realpath(
	await mkdtemp(join(tmpdir(), 'svarness-eval-command-')),
);

const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** A project: a git repository with one commit, and cases outside it. */
async function project() {
	const root = await mkdtemp(join(scratch, 'project-'));
	await writeFile(join(root, 'answer.txt'), 'old\n');
	git(root, 'init', '-q');
	git(root, 'add', '.');

	git(
		root,
		'-c',
		'user.name=t',
		'-c',
		'user.email=t@t',
		'commit',
		'-qm',
		'start',
	);

	return { root, commit: git(root, 'rev-parse', 'HEAD') };
}

const defaults = (
	workspace_cases: string,
	extra: Partial<EvalDefaults> = {},
): EvalDefaults => ({
	cases: () => workspace_cases,
	results: (workspace) =>
		join(workspace, '.svarness', 'eval-results'),
	tokens: () => repo_tokens,
	trust: false,
	sources: async (names) =>
		names.map((name) =>
			scripted_source(name, [writes(['answer.txt', 'new\n']), done]),
		),
	...extra,
});

test('eval run, with a scripted model and cases outside the project, writes results there', async () => {
	const { root, commit } = await project();
	const cases = await mkdtemp(join(scratch, 'cases-'));
	const dir = join(cases, 'change-answer');
	await mkdir(dir);

	await writeFile(
		join(dir, 'case.json'),
		JSON.stringify({
			prompt: 'Make answer.txt say new.',
			base: { commit },
			checks: [
				{
					name: 'says new',
					argv: [
						process.execPath,
						'{checks}/file-text.js',
						'answer.txt',
						'--has',
						'new',
					],
				},
			],
		}),
	);

	const lines: string[] = [];
	const log = console.log;
	console.log = (line: string) => void lines.push(line);

	try {
		await run_eval(
			[
				'--model',
				'script/one',
				'--attempts',
				'2',
				'--db',
				join(scratch, 'events.db'),
			],
			root,
			defaults(cases),
			'help',
		);
	} finally {
		console.log = log;
	}

	const results_dir = join(root, '.svarness', 'eval-results');
	const [file] = await readdir(results_dir);

	const results = v.parse(
		results_schema,
		JSON.parse(await readFile(join(results_dir, file!), 'utf8')),
	);

	expect(results.runs.map((run) => [run.case, run.passed])).toEqual([
		['change-answer', true],
		['change-answer', true],
	]);
	expect(lines.join('\n')).toContain('script/one');
	// The attempts' worktrees are gone from the project's repository.
	expect(git(root, 'worktree', 'list').split('\n')).toHaveLength(1);
});

test('eval run needs at least one model', async () => {
	await expect(
		run_eval([], scratch, defaults(scratch), 'the help text'),
	).rejects.toThrow('the help text');
});

test('the shared check scripts are found from source and next to a bundle', async () => {
	expect(bundled_checks_dir()).toBe(repo_tokens.checks);

	const dist = await mkdtemp(join(scratch, 'dist-'));
	expect(bundled_checks_dir(dist)).toBeUndefined();
	await mkdir(join(dist, 'eval-checks'));
	await writeFile(join(dist, 'eval-checks', 'file-text.js'), '');
	expect(bundled_checks_dir(dist)).toBe(join(dist, 'eval-checks'));
});

const store = (saved?: boolean) => ({
	saved: (path: string) =>
		saved === undefined ? undefined : { path, trusted: saved },
	save: () => {},
});

test('cases inside the project need the folder trusted; cases elsewhere do not', () => {
	const input = {
		workspace: '/work/app',
		cases: '/work/app/.svarness/evals',
	};

	expect(cases_trust_problem({ ...input, store: store() })).toContain(
		'--approve',
	);

	expect(
		cases_trust_problem({ ...input, store: store(false) }),
	).toContain('not trusted');

	expect(
		cases_trust_problem({ ...input, store: store(true) }),
	).toBeUndefined();

	expect(
		cases_trust_problem({
			...input,
			store: store(false),
			override: true,
		}),
	).toBeUndefined();

	expect(
		cases_trust_problem({
			...input,
			store: store(true),
			override: false,
		}),
	).toContain('not trusted');

	expect(
		cases_trust_problem({
			workspace: '/work/app',
			cases: '/elsewhere/evals',
			store: store(),
		}),
	).toBeUndefined();
});

test('trust is checked before any cases load', async () => {
	const cases = join(scratch, 'no-such-project-cases');

	await expect(
		run_eval(
			[
				'--model',
				'a/b',
				'--workspace',
				scratch,
				'--cases',
				cases,
				'--no-approve',
			],
			scratch,
			defaults(cases, { trust: true }),
			'help',
		),
	).rejects.toThrow(/--approve|not trusted/);
});

afterAll(() => rm(scratch, { recursive: true, force: true }));
