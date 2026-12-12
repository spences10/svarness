import { open_eval_database } from './observe.ts';
import {
	copyFile,
	cp,
	mkdtemp,
	readFile,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as v from 'valibot';
import {
	afterAll,
	beforeAll,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import { live_ports, run_argv } from './improve-live.ts';
import { results_schema } from './results.ts';
import { scripted_source } from './scripted.ts';

const repo = resolve(import.meta.dirname, '../../..');
const tree = await mkdtemp(join(tmpdir(), 'eval-launch-'));
const pkg = 'packages/eval';
const task = 'report-to-named-path';

// A worktree with the real source runner and one case. Replace only
// the provider so neither subprocess needs credentials or a network.
beforeAll(async () => {
	vi.stubEnv('SVARNESS_DB_PATH', join(tree, 'events.db'));
	vi.stubEnv('XDG_CONFIG_HOME', tree);
	vi.stubEnv('TMPDIR', tree);
	vi.stubEnv('pnpm_config_offline', 'true');
	await copyFile(
		join(repo, 'package.json'),
		join(tree, 'package.json'),
	);
	await cp(import.meta.dirname, join(tree, pkg, 'src'), {
		recursive: true,
	});

	for (const path of [
		'node_modules',
		`${pkg}/node_modules`,
		`${pkg}/checks`,
	])
		await symlink(join(repo, path), join(tree, path), 'dir');

	const fixture = join(pkg, 'cases/tuning', task);
	await cp(join(repo, fixture), join(tree, fixture), {
		recursive: true,
	});
	await writeFile(
		join(tree, pkg, 'src/live.ts'),
		`import { scripted_source } from './scripted.ts';
		import { solutions } from './solutions.ts';
		export const live_sources = (names) => names.map(name =>
			scripted_source(name, name === 'script/down'
				? [{ type: 'throw' }] : solutions.get('${task}')));`,
	);
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await rm(tree, { recursive: true, force: true });
});

test('improve rejects a command that could not start', async () => {
	await expect(
		run_argv(tree, [join(tree, 'missing-command')]),
	).rejects.toMatchObject({ code: 'ENOENT' });
});

test.each(['stdout', 'stderr'])(
	'improve keeps only the tail of excessive %s',
	async (stream) => {
		const result = await run_argv(tree, [
			process.execPath,
			'-e',
			`process.${stream}.write('x'.repeat(1_000_000) + 'end'); process.exitCode = 7;`,
		]);

		expect(result.code).toBe(7);
		expect(result.output).toHaveLength(20_000);
		expect(result.output.endsWith('end')).toBe(true);
	},
);

const success = {
	case: task,
	model: 'script/good',
	passed: true,
	rounds: 2,
};

test('the source CLI runs a tool turn and reports provider errors', async () => {
	const out = join(tree, 'results.json');

	const result = await run_argv(
		tree,
		[
			'pnpm',
			'run',
			'eval',
			'run',
			'--model',
			success.model,
			'--model',
			'script/down',
			'--attempts',
			'1',
			'--out',
			out,
		],
		{ PWD: tree },
	);

	expect(result.code, result.output).toBe(0);

	const { runs } = v.parse(
		results_schema,
		JSON.parse(await readFile(out, 'utf8')),
	);

	expect(runs[0]?.error).toBeUndefined();
	expect(runs[0]).toMatchObject(success);
	expect(runs[1]).toMatchObject({
		model: 'script/down',
		passed: false,
		rounds: 1,
		error: expect.stringContaining('Model request failed'),
	});
	expect(result.output).toContain(runs[1]!.error!);
}, 15_000);

const config = {
	repo,
	proposer: scripted_source('script/proposer', []),
	eval_run_id: 'test',
	base: 'main',
	log: () => {},
};

test('improve rejects a database its children cannot share', () => {
	using db = open_eval_database(tree, ':memory:');
	expect(() => live_ports({ ...config, db })).toThrow('--db file');
});

test('improve reads worktree tool calls from the selected database', async () => {
	const start = join(tree, 'caller');
	using db = open_eval_database(start, 'selected traces.db');
	expect(db.filename).toBe(join(start, 'selected traces.db'));
	const ports = live_ports({ ...config, db });

	const { runs } = await ports.run_suite(
		tree,
		'tuning',
		success.model,
	);

	expect(runs).toHaveLength(3);

	for (const run of runs) {
		expect(run.error).toBeUndefined();
		expect(run).toMatchObject(success);

		const evidence = await ports.evidence([
			{ ...run, failed_checks: [] },
		]);

		expect(evidence).toContain('reports/summary.md');
	}
}, 15_000);
