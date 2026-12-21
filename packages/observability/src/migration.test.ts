import {
	open_database,
	read_sql,
	type Database,
} from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { open_observability } from './index.ts';

const redact = (text: string) => text;

const version_2 = `
CREATE TABLE events (
    id INTEGER PRIMARY KEY, workspace TEXT NOT NULL, session_id TEXT NOT NULL,
    turn_id TEXT NOT NULL, turn_ordinal INTEGER NOT NULL CHECK (turn_ordinal >= 0),
    sequence INTEGER NOT NULL CHECK (sequence >= 0), ts INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('tool_start', 'tool_end', 'request')),
    provider TEXT, model TEXT, payload_json TEXT NOT NULL,
    truncated INTEGER NOT NULL DEFAULT 0 CHECK (truncated IN (0, 1)),
    call_id TEXT, tool_name TEXT, is_error INTEGER CHECK (is_error IN (0, 1)),
    error_text TEXT, exit_code INTEGER, duration_ms INTEGER, input_tokens INTEGER,
    output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER,
    cost_usd REAL, UNIQUE (turn_id, sequence)
);
CREATE INDEX events_session ON events (workspace, session_id, turn_ordinal);
CREATE INDEX events_ts ON events (ts);
CREATE INDEX events_errors ON events (tool_name) WHERE is_error = 1;
CREATE VIEW tool_spans AS SELECT id, workspace, session_id, turn_id, turn_ordinal,
    sequence, ts - duration_ms AS started_at, ts AS ended_at, duration_ms, call_id,
    tool_name, is_error, error_text, exit_code, payload_json
FROM events WHERE type = 'tool_end';
CREATE VIEW turn_spans AS SELECT workspace, session_id, turn_id,
    min(turn_ordinal) AS turn_ordinal, min(coalesce(ts - duration_ms, ts)) AS started_at,
    max(ts) AS ended_at, count(*) AS events, sum(type = 'request') AS requests,
    sum(type = 'tool_end') AS tools, sum(type = 'tool_end' AND is_error = 1) AS tool_errors,
    sum(type = 'request' AND is_error = 1) AS request_errors,
    coalesce(sum(input_tokens), 0) AS input_tokens,
    coalesce(sum(output_tokens), 0) AS output_tokens, coalesce(sum(cost_usd), 0) AS cost_usd
FROM events GROUP BY workspace, session_id, turn_id;
CREATE TABLE eval_runs (
    session_id TEXT PRIMARY KEY, eval_run_id TEXT NOT NULL, suite TEXT NOT NULL,
    case_name TEXT NOT NULL, attempt INTEGER NOT NULL CHECK (attempt >= 1),
    model TEXT NOT NULL, started_at INTEGER NOT NULL
);
CREATE INDEX eval_runs_run ON eval_runs (eval_run_id, case_name, attempt);
CREATE TABLE schema_versions (module TEXT PRIMARY KEY, version INTEGER NOT NULL);
INSERT INTO schema_versions VALUES ('observability', 2);
`;

function old_database() {
	const db = open_database(':memory:');
	db.exec(version_2);

	db.exec(`INSERT INTO events
		(id, workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, provider, model,
		payload_json, call_id, tool_name, is_error, duration_ms, cost_usd)
		VALUES
		(7, '/w', 's', 't1', 0, 0, 100, 'request', 'p', 'm', '{"a":1}', NULL, NULL, 0, 50, 0.25),
		(9, '/w', 's', 't1', 0, 1, 200, 'tool_end', NULL, NULL, '{"b":2}', 'c1', 'read', 1, 40, NULL)`);

	return db;
}

const shape = (db: Database) => ({
	columns: db
		.prepare(
			'SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info(?)',
		)
		.values('events'),
	indexes: db
		.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'events' AND sql IS NOT NULL ORDER BY name",
		)
		.values(),
	views: db
		.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name",
		)
		.values(),
	view_sql: db
		.prepare(
			"SELECT name, sql FROM sqlite_master WHERE type = 'view' ORDER BY name",
		)
		.values(),
	view_columns: db
		.prepare('SELECT name FROM pragma_table_info(?)')
		.values('turn_spans'),
});

test('a version 2 database upgrades with its rows and ids kept', () => {
	const db = old_database();
	open_observability(db, { redact });

	expect(
		db
			.prepare(
				'SELECT id, turn_id, sequence, type, payload_json, tool_name, is_error, duration_ms, cost_usd FROM events ORDER BY id',
			)
			.values(),
	).toEqual([
		[7, 't1', 0, 'request', '{"a":1}', null, 0, 50, 0.25],
		[9, 't1', 1, 'tool_end', '{"b":2}', 'read', 1, 40, null],
	]);

	expect(
		db
			.prepare(
				"SELECT version FROM schema_versions WHERE module = 'observability'",
			)
			.values(),
	).toEqual([[6]]);

	expect(
		db.prepare('SELECT tool_name, ended_at FROM tool_spans').values(),
	).toEqual([['read', 200]]);

	expect(
		db
			.prepare(
				'SELECT requests, tools, tool_errors, cost_usd, check_outcome, reverted FROM turn_spans',
			)
			.values(),
	).toEqual([[1, 1, 1, 0.25, 'none', 0]]);

	const insert = (type: string, sequence: number) =>
		db
			.prepare(
				`INSERT INTO events (workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, payload_json)
				VALUES ('/w', 's', 't1', 0, ?, 1, ?, '{}')`,
			)
			.run(sequence, type);

	insert('check', 2);
	insert('revert', 3);
	expect(() => insert('other', 4)).toThrow();
	expect(
		db.prepare('SELECT max(id) AS id FROM events').get(),
	).toEqual({ id: 11 });
	expect(() => insert('check', 3)).toThrow();
});

test('migration pairs old nested calls by run and call ID without rewriting event payloads', () => {
	using db = old_database();
	db.exec(`INSERT INTO events
		(workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, payload_json, call_id, tool_name)
		VALUES
		('/w', 's', 't2', 1, 0, 300, 'tool_start', '{"parent_call_id":"outer"}', 'c1', 'read'),
		('/w', 's', 't2', 1, 1, 350, 'tool_end', '{}', 'c1', 'read')`);
	open_observability(db, { redact });
	expect(
		db
			.prepare(
				'SELECT tool_scope, payload_json FROM tool_spans ORDER BY id',
			)
			.values(),
	).toEqual([
		['direct', '{"b":2}'],
		['nested', '{}'],
	]);
});

test('an upgraded database has the same tables, indexes and views as a new one', () => {
	const upgraded = old_database();
	open_observability(upgraded, { redact });
	const fresh = open_database(':memory:');
	open_observability(fresh, { redact });

	expect(shape(upgraded)).toEqual(shape(fresh));
	expect(shape(fresh).view_columns.flat()).toContain('check_outcome');
	expect(shape(fresh).view_columns.flat()).toContain('reverted');
});

test('a database of version 1 reaches version 6 in one open', () => {
	const db = open_database(':memory:');
	db.exec(
		version_2.replace(
			/CREATE TABLE eval_runs[\s\S]*?eval_runs_run[^;]*;/,
			'',
		),
	);
	db.exec('UPDATE schema_versions SET version = 1');
	open_observability(db, { redact });

	expect(
		db
			.prepare(
				"SELECT version FROM schema_versions WHERE module = 'observability'",
			)
			.values(),
	).toEqual([[6]]);
});

test('opening an upgraded database again changes nothing', () => {
	const db = old_database();
	open_observability(db, { redact });
	const before = shape(db);
	open_observability(db, { redact });
	expect(shape(db)).toEqual(before);
});

function version_3_database() {
	const db = old_database();
	db.exec(
		read_sql(
			new URL('./migrations/003-turn-outcomes.sql', import.meta.url),
		),
	);
	db.exec(
		"UPDATE schema_versions SET version = 3 WHERE module = 'observability'",
	);
	db.exec(`INSERT INTO events
		(workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, payload_json, is_error)
		VALUES
		('/w', 's', 't1', 0, 2, 900000000, 'check', '{}', 0),
		('/w', 's', 't1', 0, 3, 900000500, 'revert', '{}', NULL),
		('/w', 's', 't2', 1, 0, 900000600, 'revert', '{}', NULL)`);

	return db;
}

const turn_times = (db: Database) =>
	db
		.prepare(
			'SELECT turn_id, started_at, ended_at, events, check_outcome, reverted FROM turn_spans ORDER BY turn_id',
		)
		.values();

test('version 3 becomes version 6 with its rows kept and turn times from the turn alone', () => {
	const db = version_3_database();

	expect(turn_times(db)).toEqual([
		['t1', 50, 900000500, 4, 'passed', 1],
		['t2', 900000600, 900000600, 1, 'none', 1],
	]);

	open_observability(db, { redact });

	expect(db.prepare('SELECT count(*) FROM events').values()).toEqual([
		[5],
	]);
	expect(turn_times(db)).toEqual([['t1', 50, 200, 4, 'passed', 1]]);
	expect(
		db
			.prepare(
				"SELECT version FROM schema_versions WHERE module = 'observability'",
			)
			.values(),
	).toEqual([[6]]);

	const fresh = open_database(':memory:');
	open_observability(fresh, { redact });
	expect(shape(db)).toEqual(shape(fresh));
});
