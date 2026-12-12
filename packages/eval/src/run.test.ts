import { Conversation } from '@svarness/core';
import { bind_model } from '@svarness/model';
import { once } from 'node:events';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { send_with_deadline } from './turn.ts';
import { load_cases, type EvalCase } from './cases.ts';
import { run_all, run_attempt } from './run.ts';
import { scripted_source, type ScriptStep } from './scripted.ts';
import { done, solutions, writes } from './solutions.ts';

const cases = [
	...(await load_cases(
		join(import.meta.dirname, '..', 'cases', 'tuning'),
	)),
	...(await load_cases(
		join(import.meta.dirname, '..', 'cases', 'held-out'),
	)),
];

function named(name: string): EvalCase {
	const found = cases.find((item) => item.name === name);

	if (!found) throw new Error(`No case ${name}`);

	return found;
}

function solution(name: string) {
	const steps = solutions.get(name);

	if (!steps) throw new Error(`No solution for ${name}`);

	return steps;
}

test('the shipped cases load', () => {
	expect(cases.map((item) => item.name).sort()).toEqual(
		[...solutions.keys()].sort(),
	);
});

for (const eval_case of cases) {
	test(`${eval_case.name}: a correct change passes every check, a bare reply passes none`, async () => {
		const good = await run_attempt(
			eval_case,
			1,
			scripted_source('script/good', solution(eval_case.name)),
		);

		expect(good.error).toBeUndefined();
		expect(good.checks.filter((check) => !check.passed)).toEqual([]);
		expect(good.passed).toBe(true);

		const bare = await run_attempt(
			eval_case,
			1,
			scripted_source('script/bare', [done]),
		);

		expect(bare.passed).toBe(false);
	});
}

test('records rounds, tokens, cost and the check outcomes', async () => {
	const record = await run_attempt(
		named('add-function-with-test'),
		2,
		scripted_source(
			'script/good',
			solution('add-function-with-test'),
		),
	);

	expect(record).toMatchObject({
		case: 'add-function-with-test',
		attempt: 2,
		model: 'script/good',
		passed: true,
		rounds: 2,
		input_tokens: 200,
		output_tokens: 20,
		cache_read_tokens: 6,
		cache_write_tokens: 2,
	});
	expect(record.cost_usd).toBeCloseTo(0.02);
	expect(record.checks.map((check) => check.name)).toEqual([
		'tests pass',
		'clamp behaves',
		'clamp has tests',
		'types check',
		'lint clean',
	]);
});

test('a partial change scores the checks it meets and fails the task', async () => {
	// Breaks the exported name only: the old name is gone, the tests fail.
	const record = await run_attempt(
		named('rename-across-files'),
		1,
		scripted_source('script/partial', [
			writes([
				'users.ts',
				'export function load_user(id: number) {\n\treturn { id, name: "Ada" };\n}\n',
			]),
			done,
		]),
	);

	const by_name = Object.fromEntries(
		record.checks.map((check) => [check.name, check.passed]),
	);

	expect(by_name).toEqual({
		'tests pass': false,
		'old name gone': false,
		'load_user exported': true,
		'types check': false,
		'lint clean': true,
	});
	expect(record.passed).toBe(false);
});

test('runs in a fresh directory and never touches the fixture', async () => {
	const eval_case = named('fix-failing-test');
	const scratch = await mkdtemp(join(tmpdir(), 'eval-fixture-copy-'));

	try {
		if (eval_case.start.kind !== 'fixture')
			throw new Error('Expected a fixture case.');

		const before = await readFile(
			join(eval_case.start.dir, 'slug.ts'),
		);

		const fixture = join(scratch, 'fixture');

		const copy: EvalCase = {
			...eval_case,
			start: { kind: 'fixture', dir: fixture },
		};

		await cp(eval_case.start.dir, fixture, { recursive: true });

		const root = await mkdtemp(join(tmpdir(), 'eval-root-'));

		try {
			await run_attempt(
				copy,
				1,
				scripted_source('script/good', solution('fix-failing-test')),
				{ rounds: 5, timeout_ms: 60_000, tmp: root },
			);

			// The model changed its copy, not the fixture, and the copy is gone.
			expect(await readFile(join(fixture, 'slug.ts'))).toEqual(
				before,
			);
			expect(await readdir(root)).toEqual([]);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	} finally {
		await rm(scratch, { recursive: true, force: true });
	}
});

test('each attempt gets its own directory', async () => {
	const root = await mkdtemp(join(tmpdir(), 'eval-root-'));

	try {
		const options = {
			rounds: 5,
			timeout_ms: 60_000,
			tmp: root,
			keep: true,
		};

		const source = scripted_source(
			'script/good',
			solution('fix-failing-test'),
		);

		const case_ = named('fix-failing-test');
		await run_attempt(case_, 1, source, options);

		// The second attempt starts from the fixture, not the first's result.
		const second = await run_attempt(case_, 2, source, options);

		expect(second.passed).toBe(true);
		expect(await readdir(root)).toHaveLength(2);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('a turn that throws is recorded, not fatal', async () => {
	const records = await run_all(
		[named('fix-failing-test')],
		[
			scripted_source('script/down', [{ type: 'throw' }]),
			scripted_source('script/good', solution('fix-failing-test')),
		],
		2,
	);

	expect(records).toHaveLength(4);
	const [down, , good] = records;

	expect(down.error).toBeTruthy();
	expect(down.passed).toBe(false);
	expect(down.rounds).toBe(1);
	expect(down.input_tokens).toBe(0);
	expect(good.error).toBeUndefined();
	expect(good.passed).toBe(true);
});

test('a turn that runs out of rounds ends with an error', async () => {
	const loop = (id: string): ScriptStep => ({
		type: 'calls',
		calls: [
			{
				type: 'toolCall',
				id,
				name: 'read',
				arguments: { path: 'slug.ts' },
			},
		],
	});

	const record = await run_attempt(
		named('fix-failing-test'),
		1,
		scripted_source('script/loop', [
			loop('a'),
			loop('b'),
			loop('c'),
			done,
		]),
		{ rounds: 1, timeout_ms: 60_000 },
	);

	expect(record.error).toContain('round limit');
	expect(record.passed).toBe(false);
});

const scratch_case = (overrides: Partial<EvalCase>): EvalCase => ({
	...named('fix-failing-test'),
	name: 'scratch',
	...overrides,
});

const reply_has = (text: string) => [
	'node',
	'{checks}/file-text.js',
	'--reply',
	'--has',
	text,
];

const pending_source = {
	name: 'script/wait',
	create: () =>
		bind_model(async (_, signal, on_text) => {
			on_text?.('Partial reply');
			await once(signal, 'abort');
			throw signal.reason;
		}),
};

test('a deadline records an error and still checks the partial reply', async () => {
	const record = await run_attempt(
		scratch_case({
			checks: [{ name: 'partial', argv: reply_has('Partial reply') }],
		}),
		1,
		pending_source,
		{ rounds: 1, timeout_ms: 500 },
	);

	expect(record.error).toContain('timed out');
	expect(record.rounds).toBe(1);
	expect(record.checks).toEqual([
		{ name: 'partial', passed: true, exit_code: 0 },
	]);
});

test('a user stop before the deadline is not a timeout', async () => {
	const conversation = new Conversation({
		model: pending_source.create(),
	});

	try {
		const result = send_with_deadline(conversation, 'Wait', 60_000);
		conversation.stop();
		expect(await result).toBeUndefined();
		expect(conversation.messages.at(-1)?.text).toContain(
			'_Stopped._',
		);
	} finally {
		conversation.dispose();
	}
});

test('setup commands run in the copy before the turn', async () => {
	const record = await run_attempt(
		scratch_case({
			setup: [['touch', 'made_by_setup']],
			checks: [
				{ name: 'setup ran', argv: ['test', '-f', 'made_by_setup'] },
			],
		}),
		1,
		scripted_source('script/bare', [done]),
	);

	expect(record.error).toBeUndefined();
	expect(record.passed).toBe(true);
});

test('a failing setup command is recorded and the checks still run', async () => {
	const record = await run_attempt(
		scratch_case({
			setup: [['false']],
			checks: [{ name: 'runs', argv: ['true'] }],
		}),
		1,
		scripted_source('script/bare', [done]),
	);

	expect(record.error).toContain('Setup failed');
	expect(record.rounds).toBe(0);
	expect(record.checks).toEqual([
		{ name: 'runs', passed: true, exit_code: 0 },
	]);
});

test('checks can read the final reply and the case folder', async () => {
	const eval_case = scratch_case({
		checks: [
			{ name: 'reply says pass', argv: reply_has('all clear') },
			{
				name: 'case folder is known',
				argv: ['test', '-f', '{case}/case.json'],
			},
		],
	});

	const said = await run_attempt(
		eval_case,
		1,
		scripted_source('script/says', [
			{ type: 'text', text: 'All clear.' },
		]),
	);

	expect(said.error).toBeUndefined();
	expect(said.passed).toBe(true);

	const silent = await run_attempt(
		eval_case,
		1,
		scripted_source('script/says', [
			{ type: 'text', text: 'Something else.' },
		]),
	);

	expect(silent.checks.map((check) => check.passed)).toEqual([
		false,
		true,
	]);
});
