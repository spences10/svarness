import type { JsonObject } from '@svarness/domain';
import { cases_folder } from '@svarness/eval-case';
import {
	eval_workspace,
	write_files,
} from '@svarness/eval-case/testing';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { project_advice, project_results } from './project-advice.ts';
import { repo_tokens } from './run.ts';
import { scripted_source } from './scripted.ts';
import { done, writes } from './solutions.ts';
import { experiment_tool, type WorkflowHost } from './workflow.ts';

const { scratch } = await eval_workspace();
const signal = new AbortController().signal;

const edit = {
	role: 'implement',
	model: 'script/fast',
	tools: 'edit',
};

async function session(trusted = true) {
	const workspace = await mkdtemp(join(scratch, 'tool-'));
	const allow = vi.fn(async () => trusted);
	const capture = vi.fn(async () => 'saved');

	const host: WorkflowHost = {
		workspace,
		allow,
		capture,
		models: async (query) => `Matches ${query}`,
		current: () => edit.model,
		inspect: (turn) => `failure in ${turn}`,
		redact: (text) => text.replaceAll('private', 'masked'),
	};

	await write_files(workspace, {
		'.svarness/evals/fix/case.json': JSON.stringify({
			prompt: 'Fix the answer',
			checks: [{ name: 'updated', argv: ['grep', 'new', 'answer'] }],
		}),
		'.svarness/evals/fix/fixture/answer': 'old',
		'.svarness/strategies/team.json': JSON.stringify({
			name: 'team',
			steps: [
				edit,
				{ ...edit, role: 'review', model: 'script/extra' },
			],
		}),
	});

	const sources = vi.fn(async (names: readonly string[]) =>
		names.map((name) =>
			scripted_source(name, [writes(['answer', 'new']), done]),
		),
	);

	const tool = experiment_tool(host, {
		cases: cases_folder,
		results: project_results,
		tokens: () => repo_tokens,
		sources,
	});

	return { tool, allow, capture, sources, workspace };
}

test('inspect, capture and preview never start checks, request trust or open a model', async () => {
	const { tool, capture, allow, sources } = await session(false);

	const info = await tool.run(
		{ action: 'inspect', turn: 3, model_query: 'private' },
		signal,
	);

	expect(info.text).toContain('failure in 3');
	expect(info.text).toContain('Cases: fix');
	expect(info.text).toContain('Strategies: team');
	expect(info.text).toContain('Matches masked');
	const check = ['node', '--test', 'spec with spaces.ts'];
	await tool.run(
		{ action: 'capture', turn: 3, case_name: 'again', check },
		signal,
	);
	expect(capture).toHaveBeenCalledWith({
		name: 'again',
		turn: 3,
		argv: check,
	});

	const result = await tool.run(
		{
			action: 'preview',
			case_name: 'fix',
			models: ['current', 'script/other'],
		},
		signal,
	);

	expect(result.text).toContain('2 attempts');
	expect(result.text).toContain('script/fast');
	expect(allow).not.toHaveBeenCalled();
	expect(sources).not.toHaveBeenCalled();
});

test('an existing checkpoint can be selected by name instead of a live turn', async () => {
	const { tool, workspace, sources } = await session();
	const checkpoint = 'failed';
	const case_name = 'checkpoint-0001';

	const path = join(
		workspace,
		'.svarness',
		'checkpoints',
		checkpoint,
		case_name,
	);

	await write_files(path, {
		'case.json': JSON.stringify({
			prompt: 'Continue',
			checks: [
				{ name: 'has answer', argv: ['test', '-f', 'answer'] },
			],
		}),
		'fixture/other': 'before',
	});

	const info = await tool.run(
		{ action: 'inspect', checkpoint },
		signal,
	);

	expect(info.text).toContain('Cases: checkpoint-0001');

	const result = await tool.run(
		{ action: 'verify', case_name, checkpoint },
		signal,
	);

	expect(result.text).toContain('fails at start: has answer');
	expect(sources).not.toHaveBeenCalled();
});

test('denied or cancelled experiments do not invoke providers or start project checks', async () => {
	const { tool, sources, allow } = await session(false);

	for (const action of ['verify', 'run']) {
		const result = await tool.run(
			{ action, case_name: 'fix' },
			signal,
		);

		expect(result.is_error).toBe(true);
		expect(result.text).toContain('/trust');
	}

	await expect(
		tool.run(
			{ action: 'run', case_name: 'fix' },
			AbortSignal.abort(),
		),
	).rejects.toThrow();
	expect(allow).toHaveBeenCalledTimes(2);
	expect(sources).not.toHaveBeenCalled();
});

test('model arguments cannot change workspace, override trust or supply flags instead of case names', async () => {
	const { tool, allow } = await session();

	const invalid: JsonObject[] = [
		{ workspace: '/other' },
		{ approve: true },
		{ case_name: '--approve' },
		{ strategy: '../other' },
		{ checkpoint: '../other' },
		{ attempts: 0 },
	];

	for (const args of invalid) {
		expect(
			(
				await tool.run(
					{ action: 'run', case_name: 'fix', ...args },
					signal,
				)
			).is_error,
		).toBe(true);
	}

	expect(allow).not.toHaveBeenCalled();
});

test('verify and optimize in chat use the project runner, report in chat and leave the fixture alone', async () => {
	const { tool, workspace, sources } = await session();
	vi.stubEnv('SVARNESS_DB_PATH', ':memory:');
	const log = vi.spyOn(console, 'log');
	const error = vi.spyOn(console, 'error');
	onTestFinished(() => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	const before = await tool.run(
		{ action: 'verify', case_name: 'fix' },
		signal,
	);

	expect(before.text).toContain('fails at start: updated');
	expect(sources).not.toHaveBeenCalled();

	const result = await tool.run(
		{
			action: 'run',
			case_name: 'fix',
			strategy: 'team',
			optimize: true,
			save_best: 'cheaper',
		},
		signal,
	);

	expect(result.is_error).toBeFalsy();
	expect(result.text).toContain('Saved team-no-review as');
	expect(await readdir(join(workspace, '.agents/skills'))).toEqual([
		'cheaper',
	]);
	expect(await project_advice(workspace, 'fix')).toContain(
		'every attempt: team-no-review',
	);
	expect(
		await readFile(
			join(cases_folder(workspace), 'fix/fixture/answer'),
			'utf8',
		),
	).toBe('old');
	expect(log).not.toHaveBeenCalled();
	expect(error).not.toHaveBeenCalled();
});
