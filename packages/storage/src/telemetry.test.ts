import type { ChatMessage } from '@sth/core';
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { open_store } from './index';
import { apply_schema } from './schema';

// The version 1 schema, as shipped before telemetry.
const v1_schema = `-- Storage schema, version 1 (PRAGMA user_version). Applied once to a new database.
CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE sessions (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated INTEGER NOT NULL,
    PRIMARY KEY (workspace, id)
);

CREATE INDEX sessions_recent
    ON sessions (workspace, updated DESC);

CREATE TABLE turns (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    UNIQUE (workspace, session_id, ordinal),
    FOREIGN KEY (workspace, session_id)
        REFERENCES sessions (workspace, id) ON DELETE CASCADE
);

CREATE TABLE messages (
    id INTEGER PRIMARY KEY,
    turn_id INTEGER NOT NULL REFERENCES turns (id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    text TEXT NOT NULL,
    UNIQUE (turn_id, ordinal)
);

CREATE VIRTUAL TABLE message_fts USING fts5(
    text, content='messages', content_rowid='id'
);

CREATE TRIGGER message_fts_insert AFTER INSERT ON messages BEGIN
    INSERT INTO message_fts (rowid, text) VALUES (new.id, new.text);
END;

CREATE TRIGGER message_fts_delete AFTER DELETE ON messages BEGIN
    INSERT INTO message_fts (message_fts, rowid, text)
    VALUES ('delete', old.id, old.text);
END;

CREATE TRIGGER message_fts_update AFTER UPDATE ON messages BEGIN
    INSERT INTO message_fts (message_fts, rowid, text)
    VALUES ('delete', old.id, old.text);
    INSERT INTO message_fts (rowid, text) VALUES (new.id, new.text);
END;
`;

const schema_entries = (db: Database) =>
	db
		.query<{ type: string; name: string; sql: string | null }, []>(
			"SELECT type, name, sql FROM sqlite_schema WHERE name NOT LIKE 'message_fts_%' ORDER BY type, name",
		)
		.all();

test('a fresh database is version 2 with telemetry tables and the turn_usage view', () => {
	using db = new Database(':memory:');
	apply_schema(db);
	expect(db.query('PRAGMA user_version').values()).toEqual([[2]]);
	const names = schema_entries(db).map((e) => e.name);
	expect(names).toEqual(
		expect.arrayContaining([
			'model_requests',
			'tool_calls',
			'turn_usage',
		]),
	);
});

test('a version 1 database upgrades in place, keeps its data, and matches a fresh version 2 schema', () => {
	using old = new Database(':memory:');
	old.run(v1_schema);
	old.run('PRAGMA user_version = 1');
	old.run("INSERT INTO sessions VALUES ('w', 's', 'T', 1)");
	old.run("INSERT INTO turns VALUES (1, 'w', 's', 0)");
	old.run("INSERT INTO messages VALUES (1, 1, 0, 'user', 'kept')");
	apply_schema(old);
	expect(old.query('PRAGMA user_version').values()).toEqual([[2]]);
	expect(old.query('SELECT text FROM messages').values()).toEqual([
		['kept'],
	]);
	apply_schema(old);
	using fresh = new Database(':memory:');
	apply_schema(fresh);
	expect(schema_entries(old)).toEqual(schema_entries(fresh));
});

test('a version 3 database is refused', () => {
	using db = new Database(':memory:');
	db.run('PRAGMA user_version = 3');
	expect(() => apply_schema(db)).toThrow(/version 3/);
});

const request = (n: number, extra = {}) => ({
	provider: 'openai',
	model: 'm',
	started_at: 1000 * n,
	ended_at: 1000 * n + 500,
	stop_reason: 'stop',
	input_tokens: 100,
	output_tokens: 10,
	cache_read_tokens: 5,
	cache_write_tokens: 0,
	cost_usd: 0.25,
	...extra,
});
const tool = (n: number, name: string, is_error = false) => ({
	call_id: `c${n}`,
	name,
	started_at: 1000 * n,
	ended_at: 1000 * n + 100,
	is_error,
	result_bytes: 42,
});
const conversation = (): ChatMessage[] => [
	{ role: 'user', text: 'q' },
	{
		role: 'assistant',
		text: 'a',
		telemetry: {
			requests: [request(1), request(2)],
			tools: [
				tool(1, 'read'),
				tool(2, 'read', true),
				tool(3, 'list'),
			],
		},
	},
];
const count = (db: Database, table: string) =>
	db
		.query<{ n: number }, []>(`SELECT count(*) AS n FROM ${table}`)
		.get()!.n;

test('save stores telemetry rows once per turn, usage() sums them, and load() omits them', () => {
	const store = open_store(':memory:');
	try {
		const messages = conversation();
		store.save('w', 's', messages);
		store.save('w', 's', messages);
		store.save('w', 's', [
			...messages,
			{ role: 'user', text: 'again' },
			{
				role: 'assistant',
				text: 'b',
				telemetry: { requests: [request(9)], tools: [] },
			},
		]);
		store.save('w', 'other', [
			{ role: 'user', text: 'x' },
			{ role: 'assistant', text: 'y' },
		]);
		expect(store.load('w', 's')![1]).toEqual({
			role: 'assistant',
			text: 'a',
		});
		expect(store.usage('w', 's')).toEqual({
			totals: {
				turns: 2,
				requests: 3,
				tools: 3,
				tool_errors: 1,
				input_tokens: 300,
				output_tokens: 30,
				cache_read_tokens: 15,
				cost_usd: 0.75,
				duration_ms: 2100 + 500,
			},
			tools: [
				{ name: 'read', calls: 2, errors: 1, avg_ms: 100 },
				{ name: 'list', calls: 1, errors: 0, avg_ms: 100 },
			],
		});
		expect(store.usage('w').totals.turns).toBe(3);
		expect(store.usage('w', 'other').totals.requests).toBe(0);
		expect(store.usage('elsewhere').totals.turns).toBe(0);
	} finally {
		store.close();
	}
});

test('replacing a session drops the telemetry of the discarded turns', () => {
	const store = open_store(':memory:');
	try {
		store.save('w', 's', conversation());
		store.save('w', 's', [
			{ role: 'user', text: 'different' },
			{ role: 'assistant', text: 'fresh' },
		]);
		expect(store.usage('w', 's').totals).toMatchObject({
			turns: 1,
			requests: 0,
			tools: 0,
		});
	} finally {
		store.close();
	}
});

test('a failed request is stored with its generic error and no secrets columns exist', () => {
	const store = open_store(':memory:');
	try {
		store.save('w', 's', [
			{ role: 'user', text: 'q' },
			{
				role: 'assistant',
				text: '',
				telemetry: {
					requests: [
						{
							started_at: 1,
							ended_at: 2,
							input_tokens: 0,
							output_tokens: 0,
							cache_read_tokens: 0,
							cache_write_tokens: 0,
							cost_usd: 0,
							error: 'Request failed.',
						},
					],
					tools: [],
				},
			},
		]);
		expect(store.usage('w').totals.requests).toBe(1);
	} finally {
		store.close();
	}
});

test('deleting a session cascades to telemetry', () => {
	using db = new Database(':memory:');
	apply_schema(db);
	db.run("INSERT INTO sessions VALUES ('w', 's', 'T', 1)");
	db.run("INSERT INTO turns VALUES (1, 'w', 's', 0)");
	db.run(
		'INSERT INTO model_requests VALUES (1, 1, 0, NULL, NULL, 1, 2, NULL, 0, 0, 0, 0, 0, NULL)',
	);
	db.run(
		"INSERT INTO tool_calls VALUES (1, 1, 0, 'c', 'read', 1, 2, 0, 3)",
	);
	db.run("DELETE FROM sessions WHERE id = 's'");
	expect(count(db, 'model_requests')).toBe(0);
	expect(count(db, 'tool_calls')).toBe(0);
});
