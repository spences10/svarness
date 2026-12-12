import { open_observability } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as v from 'valibot';
import { load_cases } from './cases.ts';
import { open_eval_store } from './observe.ts';
import { results_schema } from './results.ts';
import { default_run_options, run_all, run_attempt } from './run.ts';
import { scripted_source, type ScriptStep } from './scripted.ts';

const [eval_case] = await load_cases(
	join(import.meta.dirname, '..', 'cases', 'tuning'),
	['fix-failing-test'],
);

// A read of a file that is not there: a tool error the log should hold.
const failing_read = (
	path = 'missing-sk-live-123456.js',
): ScriptStep => ({
	type: 'calls',
	calls: [
		{
			type: 'toolCall',
			id: 'c1',
			name: 'read',
			arguments: { path },
		},
	],
});

const done: ScriptStep = { type: 'text', text: 'Done.' };

function observed(auth_path?: string) {
	const db = open_database(':memory:');

	const store = auth_path
		? open_eval_store(db, auth_path)
		: open_observability(db, { redact: (text) => text });

	return {
		db,
		options: {
			...default_run_options,
			observation: { store, eval_run_id: 'run-1', suite: 'shipped' },
		},
	};
}

type Row = Record<string, string | number | null>;

test('a tool error lands in events under the attempt, with its labels', async () => {
	const { db, options } = observed();

	const record = await run_attempt(
		eval_case,
		2,
		scripted_source('script/bad', [failing_read(), done]),
		options,
	);

	expect(record.session_id).toBeTruthy();

	const events = db
		.prepare<Row, [string]>(
			`SELECT e.tool_name, e.is_error, e.error_text, l.eval_run_id, l.suite,
				l.case_name, l.attempt, l.model
			FROM events e JOIN eval_runs l ON l.session_id = e.session_id
			WHERE e.session_id = ? AND e.type = 'tool_end'`,
		)
		.all(record.session_id!);

	expect(events).toHaveLength(1);

	expect(events[0]).toMatchObject({
		tool_name: 'read',
		is_error: 1,
		eval_run_id: 'run-1',
		suite: 'shipped',
		case_name: 'fix-failing-test',
		attempt: 2,
		model: 'script/bad',
	});
	expect(events[0].error_text).toBeTruthy();

	// The model requests are in the same session.
	expect(
		db
			.prepare<Row, [string]>(
				"SELECT count(*) AS n FROM events WHERE session_id = ? AND type = 'request'",
			)
			.get(record.session_id!),
	).toEqual({ n: 2 });
});

test('every attempt has its own session, and the run id is shared', async () => {
	const { db, options } = observed();

	const records = await run_all(
		[eval_case],
		[scripted_source('script/a', [done])],
		2,
		options,
	);

	const ids = records.map((record) => record.session_id ?? '');
	expect(new Set(ids).size).toBe(2);

	expect(
		db
			.prepare<Row, []>('SELECT DISTINCT eval_run_id FROM eval_runs')
			.all(),
	).toEqual([{ eval_run_id: 'run-1' }]);

	expect(
		db
			.prepare<Row, []>(
				'SELECT session_id FROM eval_runs ORDER BY attempt',
			)
			.all()
			.map((row) => row.session_id),
	).toEqual(ids);
});

test('eval events mask all session credentials read after the store opens', async () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'eval-auth-'));
	const { db, options } = observed(join(dir.path, 'auth.json'));

	const files = {
		'auth.json': {
			openai: { key: 'fake-model' },
			oauth: { access: 'fake-access', refresh: 'fake-refresh' },
		},
		'talk.json': { providers: { speech: { key: 'fake-speech' } } },
		'sandboxes.json': { keys: { daytona: 'fake-sandbox' } },
		'mcp-auth.json': {
			servers: {
				remote: {
					serverUrl: 'https://example.invalid',
					tokens: {
						access_token: 'fake-mcp-access',
						refresh_token: 'fake-mcp-refresh',
					},
				},
			},
		},
	};

	for (const [name, data] of Object.entries(files))
		writeFileSync(join(dir.path, name), JSON.stringify(data));

	const path =
		'missing-fake-model-fake-access-fake-refresh-fake-speech-fake-sandbox-fake-mcp-access-fake-mcp-refresh.js';

	await run_attempt(
		eval_case,
		1,
		scripted_source('script/bad', [failing_read(path), done]),
		options,
	);

	const [row] = db
		.prepare<Row, []>(
			"SELECT payload_json, error_text FROM events WHERE type = 'tool_end'",
		)
		.all();

	for (const text of [row.payload_json, row.error_text]) {
		expect(text).not.toContain('fake-');
		expect(text).toContain(
			`missing${'-[REDACTED:Known Secret]'.repeat(7)}.js`,
		);
	}
});

test('a run without a store still records its session id', async () => {
	const record = await run_attempt(
		eval_case,
		1,
		scripted_source('script/a', [done]),
	);

	expect(record.session_id).toBeTruthy();
});

test('a results file without session ids still loads', () => {
	const old = {
		version: 1,
		started_at: '2026-01-01T00:00:00.000Z',
		attempts: 1,
		models: ['p/m'],
		runs: [
			{
				case: 'c',
				attempt: 1,
				model: 'p/m',
				checks: [{ name: 'x', passed: true, exit_code: 0 }],
				passed: true,
				rounds: 1,
				input_tokens: 1,
				output_tokens: 1,
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				cost_usd: 0,
				duration_ms: 1,
			},
		],
	};

	expect(
		v.parse(results_schema, old).runs[0].session_id,
	).toBeUndefined();
});
