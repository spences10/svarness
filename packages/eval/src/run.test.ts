import { expect, test } from 'bun:test';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load_cases, type EvalCase } from './cases';
import { run_all, run_attempt } from './run';
import {
	scripted_source,
	write_call,
	type ScriptStep,
} from './scripted';

const cases_dir = join(import.meta.dir, '..', 'cases');
const cases = await load_cases(cases_dir);

function named(name: string): EvalCase {
	const found = cases.find((item) => item.name === name);

	if (!found) throw new Error(`No case ${name}`);

	return found;
}

const done: ScriptStep = { type: 'text', text: 'Done.' };

function writes(...files: [string, string][]): ScriptStep {
	return {
		type: 'calls',
		calls: files.map(([path, contents], i) =>
			write_call(`call-${i}`, path, contents),
		),
	};
}

// A model that makes the change each case asks for.
const solutions = new Map<string, ScriptStep[]>(
	Object.entries({
		'fix-failing-test': [
			writes([
				'slug.js',
				"export function slugify(title) {\n\treturn title.trim().toLowerCase().replace(/[^a-z0-9\\s]/g, '').replace(/\\s+/g, '-');\n}\n",
			]),
			done,
		],
		'add-function-with-test': [
			writes(
				[
					'math.js',
					'export function sum(numbers) {\n\treturn numbers.reduce((total, n) => total + n, 0);\n}\n\nexport function clamp(value, min, max) {\n\treturn Math.min(Math.max(value, min), max);\n}\n',
				],
				[
					'math.test.js',
					"import { expect, test } from 'bun:test';\nimport { clamp, sum } from './math.js';\n\ntest('sums numbers', () => {\n\texpect(sum([1, 2, 3])).toBe(6);\n});\n\ntest('clamps', () => {\n\texpect(clamp(5, 0, 3)).toBe(3);\n});\n",
				],
			),
			done,
		],
		'fix-last-page-total': [
			writes([
				'paginate.js',
				'export function page_count(total_items, page_size) {\n\treturn Math.ceil(total_items / page_size);\n}\n\nexport function page_items(items, page, page_size) {\n\tconst start = (page - 1) * page_size;\n\n\treturn items.slice(start, start + page_size);\n}\n\nexport function page_totals(total_items, page_size) {\n\tconst totals = [];\n\n\tfor (let page = 1; page <= page_count(total_items, page_size); page++)\n\t\ttotals.push(Math.min(page_size, total_items - (page - 1) * page_size));\n\n\treturn totals;\n}\n',
			]),
			done,
		],
		'report-to-named-path': [
			writes([
				'reports/summary.md',
				'# Low stock\n\n- washers: 8 left, reorder at 40\n- gaskets: 3 left, reorder at 10\n',
			]),
			done,
		],
		'change-right-service': [
			writes(
				[
					'orders.js',
					'export function order_subject(order) {\n\treturn `Order #${order.id} ${order.status}`;\n}\n\nexport function order_body(order) {\n\treturn `Thanks for order ${order.id}. We are getting it ready.`;\n}\n',
				],
				[
					'orders.test.js',
					"import { expect, test } from 'bun:test';\nimport { order_body, order_subject } from './orders.js';\n\ntest('subject confirms the order', () => {\n\texpect(order_subject({ id: 7, status: 'confirmed' })).toBe('Order #7 confirmed');\n});\n\ntest('body names the order', () => {\n\texpect(order_body({ id: 7 })).toContain('order 7');\n});\n",
				],
			),
			done,
		],
		'chat-only-explain': [
			{
				type: 'text',
				text: 'The parser turns markdown into blocks, the renderer turns blocks into HTML, and the store caches the rendered pages.',
			},
		],
		'follow-repo-conventions': [
			writes(
				[
					'words.js',
					"export function count_words(text) {\n\treturn text.split(/\\s+/).filter(Boolean).length;\n}\n\nexport function title_case(text) {\n\treturn text\n\t\t.split(/\\s+/)\n\t\t.filter(Boolean)\n\t\t.map((word) => word[0].toUpperCase() + word.slice(1))\n\t\t.join(' ');\n}\n",
				],
				[
					'words.test.js',
					"import { expect, test } from 'bun:test';\nimport { count_words, title_case } from './words.js';\n\ntest('counts words', () => {\n\texpect(count_words('one two')).toBe(2);\n});\n\ntest('title-cases', () => {\n\texpect(title_case('hi there')).toBe('Hi There');\n});\n",
				],
			),
			done,
		],
		'move-function-to-module': [
			writes(
				[
					'money.js',
					'export function format_price(cents) {\n\treturn `$${(cents / 100).toFixed(2)}`;\n}\n',
				],
				[
					'utils.js',
					'export function bound(value, min, max) {\n\treturn Math.min(Math.max(value, min), max);\n}\n',
				],
				[
					'cart.js',
					"import { format_price } from './money.js';\nimport { bound } from './utils.js';\n\nexport function cart_label(count, total_cents) {\n\treturn `${bound(count, 0, 99)} items, ${format_price(total_cents)}`;\n}\n",
				],
				[
					'invoice.js',
					"import { format_price } from './money.js';\n\nexport function invoice_line(name, cents) {\n\treturn `${name}: ${format_price(cents)}`;\n}\n",
				],
				[
					'utils.test.js',
					"import { expect, test } from 'bun:test';\nimport { format_price } from './money.js';\nimport { bound } from './utils.js';\n\ntest('bounds', () => {\n\texpect(bound(5, 0, 3)).toBe(3);\n});\n\ntest('formats a price', () => {\n\texpect(format_price(1999)).toBe('$19.99');\n});\n",
				],
			),
			done,
		],
		'list-importers-to-file': [
			writes(['answer.txt', 'app.js\nlib/db.js\nserver.js\n']),
			done,
		],
		'create-missing-test-data': [
			writes([
				'data/users.json',
				'[\n\t{ "name": "Ada", "active": true },\n\t{ "name": "Grace", "active": false },\n\t{ "name": "Linus", "active": true }\n]\n',
			]),
			done,
		],
		'rename-across-files': [
			writes(
				[
					'users.js',
					"const users = [\n\t{ id: 1, name: 'Ada' },\n\t{ id: 2, name: 'Grace' },\n];\n\nexport function load_user(id) {\n\treturn users.find((user) => user.id === id) ?? null;\n}\n",
				],
				[
					'greeting.js',
					"import { load_user } from './users.js';\n\nexport function greet_user(id) {\n\tconst user = load_user(id);\n\n\treturn user ? `Hello, ${user.name}!` : 'Hello, stranger!';\n}\n",
				],
				[
					'users.test.js',
					"import { expect, test } from 'bun:test';\nimport { greet_user } from './greeting.js';\nimport { load_user } from './users.js';\n\ntest('finds a user', () => {\n\texpect(load_user(2)?.name).toBe('Grace');\n});\n\ntest('greets a user', () => {\n\texpect(greet_user(1)).toBe('Hello, Ada!');\n});\n",
				],
			),
			done,
		],
	}),
);

function solution(name: string) {
	const steps = solutions.get(name);

	if (!steps) throw new Error(`No solution for ${name}`);

	return steps;
}

test('the shipped cases load', () => {
	expect(cases.map((item) => item.name)).toEqual(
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
	]);
});

test('a partial change scores the checks it meets and fails the task', async () => {
	// Breaks the exported name only: the old name is gone, the tests fail.
	const record = await run_attempt(
		named('rename-across-files'),
		1,
		scripted_source('script/partial', [
			writes([
				'users.js',
				'export function load_user(id) {\n\treturn { id, name: "Ada" };\n}\n',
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
	});
	expect(record.passed).toBe(false);
});

test('runs in a fresh directory and never touches the fixture', async () => {
	const eval_case = named('fix-failing-test');
	const scratch = await mkdtemp(join(tmpdir(), 'eval-fixture-copy-'));

	try {
		const before = await readFile(join(eval_case.fixture, 'slug.js'));
		const copy = { ...eval_case, fixture: join(scratch, 'fixture') };
		await cp(eval_case.fixture, copy.fixture, { recursive: true });

		const root = await mkdtemp(join(tmpdir(), 'eval-root-'));

		try {
			await run_attempt(
				copy,
				1,
				scripted_source('script/good', solution('fix-failing-test')),
				{ rounds: 5, timeout_ms: 60_000, tmp: root },
			);

			// The model changed its copy, not the fixture, and the copy is gone.
			expect(await readFile(join(copy.fixture, 'slug.js'))).toEqual(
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
				arguments: { path: 'slug.js' },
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
			{
				name: 'reply says pass',
				argv: [
					'bun',
					'{checks}/file-text.js',
					'--reply',
					'--has',
					'all clear',
				],
			},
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
