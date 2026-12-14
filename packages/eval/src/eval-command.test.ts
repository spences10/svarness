import {
	eval_workspace,
	fixture_git as git,
} from '@svarness/eval-case/testing';
import { open_observability } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { bundled_checks_dir } from './command.ts';
import { run_eval, type EvalDefaults } from './eval-command.ts';
import { results_schema } from './results.ts';
import { repo_tokens } from './run.ts';
import { scripted_source } from './scripted.ts';
import { done, writes } from './solutions.ts';
import * as v from 'valibot';

const { scratch, repo } = await eval_workspace();

const defaults = (
	workspace_cases: string,
	extra: Partial<EvalDefaults> = {},
): EvalDefaults => ({
	cases: () => workspace_cases,
	results: (workspace) =>
		join(workspace, '.svarness', 'eval-results'),
	tokens: () => repo_tokens,
	sources: async (names) =>
		names.map((name) =>
			scripted_source(name, [writes(['answer.txt', 'new\n']), done]),
		),
	...extra,
});

test('eval run writes project results without pruning earlier sessions', async () => {
	const root = await repo({ 'answer.txt': 'old\n' });
	const path = join(scratch, 'events.db');
	using db = open_database(path);

	// Older than the default 14 days, still within the terminal's limit.
	const log_store = open_observability(db, {
		redact: (text) => text,
		days: 365,
		now: () => Date.now() - 30 * 86_400_000,
	});

	log_store.record({ workspace: root, session_id: 'earlier' }, 0, {
		type: 'tool_start',
		call_id: 'read-1',
		name: 'read',
	});
	log_store.end_turn();

	const commit = git(root, 'rev-parse', 'HEAD');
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
			['--model', 'script/one', '--attempts', '2', '--db', path],
			root,
			defaults(cases),
			'help',
		);
	} finally {
		console.log = log;
	}

	expect(log_store.trace('earlier').prompts).toHaveLength(1);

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
			defaults(cases, { trust: { setting: 'ask' } }),
			'help',
		),
	).rejects.toThrow(/--approve|not trusted/);
});
