import { apply_schema, open_database } from '@svarness/sqlite';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { handoff_channels } from './channel-handoff.ts';

// Frozen legacy rows: two disconnected rooms, a renamed author and a clock change.
const legacy = `
	CREATE TABLE rooms (id TEXT PRIMARY KEY, name TEXT, coordinator TEXT);
	CREATE TABLE room_members (
		room TEXT REFERENCES rooms(id) ON DELETE CASCADE, id TEXT, kind TEXT,
		name TEXT, workspace TEXT, alias TEXT, owner TEXT, PRIMARY KEY (room, id)
	);
	CREATE TABLE active_rooms (
		session TEXT PRIMARY KEY, room TEXT,
		FOREIGN KEY (room, session) REFERENCES room_members(room, id) ON DELETE CASCADE
	);
	CREATE TABLE room_posts (
		id TEXT PRIMARY KEY, room TEXT REFERENCES rooms(id) ON DELETE CASCADE,
		sender TEXT, author TEXT, target TEXT, text TEXT, time INTEGER, reply_to TEXT
	);
	CREATE TABLE room_deliveries (
		post TEXT REFERENCES room_posts(id) ON DELETE CASCADE,
		recipient TEXT, state TEXT, PRIMARY KEY (post, recipient)
	);
	INSERT INTO rooms VALUES ('r', 'release', 'lead'), ('other', 'release', 'remote');
	INSERT INTO room_members VALUES
		('r', 'lead', 'session', 'Lead', '/p', 'coordinator', NULL),
		('other', 'remote', 'session', 'Remote', '/q', 'coordinator', NULL),
		('r', 'agent', 'agent', 'api', '/p', 'qa', 'lead');
	INSERT INTO active_rooms VALUES ('remote', 'other'), ('agent', 'r');
	INSERT INTO room_posts VALUES
		('post', 'r', 'agent', 'api', 'coordinator', 'Ship?', 2, NULL),
		('unrelated', 'other', 'remote', 'coordinator', 'all', 'Elsewhere', 1, NULL),
		('reply', 'r', 'lead', 'coordinator', 'all', 'Yes', 3, 'post');
	INSERT INTO room_deliveries VALUES ('post', 'lead', 'pending');
`;

const plans = `
	ALTER TABLE room_posts ADD COLUMN plan_json TEXT;
	INSERT INTO room_posts VALUES
		('goal', 'r', 'lead', 'coordinator', 'goal', 'Ship', 4, NULL, '{"kind":"goal","depends":[]}'),
		('revision', 'r', 'lead', 'coordinator', 'goal', 'Ship Friday', 5, NULL, '{"kind":"revision","previous":"goal"}');
`;

function prior_database(version = 2) {
	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'channel-handoff-'),
	);

	onTestFinished(() => dir.remove());
	const db = open_database(join(dir.path, 'state.db'));
	onTestFinished(() => db[Symbol.dispose]());
	apply_schema(
		db,
		'collaboration',
		version,
		version === 1 ? legacy : legacy + plans,
	);

	return db;
}

test('handoff stops already-open writers from changing rooms, selection or posts', () => {
	const db = prior_database();
	using other = open_database(db.filename);

	const writes = [
		"INSERT INTO rooms VALUES ('new', 'another', 'lead')",
		"UPDATE rooms SET name = 'new' WHERE id = 'r'",
		"INSERT INTO room_members VALUES ('r', 'x', 'session', 'X', '/x', 'x', NULL)",
		"DELETE FROM room_members WHERE id = 'agent'",
		"INSERT INTO active_rooms VALUES ('lead', 'r')",
		"DELETE FROM active_rooms WHERE session = 'remote'",
		"INSERT INTO room_posts VALUES ('late', 'r', 'lead', 'coordinator', 'all', 'late', 6, NULL, NULL)",
		"DELETE FROM rooms WHERE id = 'r'",
	].map((sql) => other.prepare(sql));

	const snapshot = handoff_channels(db, 'target');

	for (const write of writes)
		expect(() => write.run()).toThrow(/migrated/i);

	expect(handoff_channels(other, 'target')).toEqual(snapshot);
});

test('handoff preserves outstanding claims and accepts late receipts once without replay', () => {
	const db = prior_database();
	using other = open_database(db.filename);
	db.exec(`INSERT INTO room_deliveries VALUES
		('reply', 'lead', 'claimed'), ('reply', 'agent', 'claimed'),
		('goal', 'lead', 'claimed'), ('goal', 'agent', 'claimed'),
		('revision', 'agent', 'claimed')`);

	const claim =
		other.prepare(`UPDATE room_deliveries SET state = 'claimed'
		WHERE post = ? AND recipient = ? AND state = 'pending'`);

	const settle = other.prepare(`UPDATE room_deliveries SET state = ?
		WHERE post = ? AND recipient = ? AND state = 'claimed'`);

	const snapshot = handoff_channels(db, 'target');
	expect(snapshot.deliveries).toEqual([
		{ post: 'post', recipient: 'lead', state: 'pending' },
		{ post: 'reply', recipient: 'lead', state: 'claimed' },
		{ post: 'reply', recipient: 'agent', state: 'claimed' },
		{ post: 'goal', recipient: 'lead', state: 'claimed' },
		{ post: 'goal', recipient: 'agent', state: 'claimed' },
		{ post: 'revision', recipient: 'agent', state: 'claimed' },
	]);
	expect(() => claim.run('post', 'lead')).toThrow(/migrated/i);
	settle.run('delivered', 'reply', 'lead');
	settle.run('queued', 'reply', 'agent');
	settle.run('failed', 'goal', 'lead');
	settle.run('pending', 'goal', 'agent');
	settle.run('failed', 'reply', 'lead');
	settle.run('delivered', 'goal', 'agent');
	expect(() => claim.run('goal', 'agent')).toThrow(/migrated/i);

	const final = handoff_channels(db, 'target');
	expect(final.deliveries).toEqual([
		{ post: 'post', recipient: 'lead', state: 'pending' },
		{ post: 'reply', recipient: 'lead', state: 'delivered' },
		{ post: 'reply', recipient: 'agent', state: 'queued' },
		{ post: 'goal', recipient: 'lead', state: 'failed' },
		{ post: 'goal', recipient: 'agent', state: 'pending' },
		{ post: 'revision', recipient: 'agent', state: 'claimed' },
	]);
	db.close();
	other.close();
	using reopened = open_database(db.filename);
	expect(handoff_channels(reopened, 'target')).toEqual(final);
});

test.each([1, 2])(
	'v%i hands off all rooms in insertion order and survives restart',
	(version) => {
		const db = prior_database(version);
		const snapshot = handoff_channels(db, 'target');

		const lead = {
			id: 'lead',
			kind: 'session',
			name: 'Lead',
			workspace: '/p',
			alias: 'coordinator',
		};

		const agent = {
			id: 'agent',
			kind: 'agent',
			name: 'api',
			workspace: '/p',
			alias: 'qa',
			owner: lead.id,
		};

		const remote = {
			...lead,
			id: 'remote',
			name: 'Remote',
			workspace: '/q',
		};

		const author = { room: 'r', sender: lead.id, author: lead.alias };

		const posts = [
			{
				id: 'post',
				room: 'r',
				sender: agent.id,
				author: 'api',
				target: lead.alias,
				text: 'Ship?',
				time: 2,
			},
			{
				id: 'unrelated',
				room: 'other',
				sender: remote.id,
				author: remote.alias,
				target: 'all',
				text: 'Elsewhere',
				time: 1,
			},
			{
				id: 'reply',
				...author,
				target: 'all',
				text: 'Yes',
				time: 3,
				reply_to: 'post',
			},
			...(version === 1
				? []
				: [
						{
							id: 'goal',
							...author,
							target: 'goal',
							text: 'Ship',
							time: 4,
							metadata: { kind: 'goal', depends: [] },
						},
						{
							id: 'revision',
							...author,
							target: 'goal',
							text: 'Ship Friday',
							time: 5,
							metadata: { kind: 'revision', previous: 'goal' },
						},
					]),
		];

		expect(snapshot).toEqual({
			format: 1,
			source: expect.stringMatching(/\S/),
			rooms: [
				{
					id: 'r',
					name: 'release',
					coordinator: lead.id,
					members: [lead, agent],
				},
				{
					id: 'other',
					name: 'release',
					coordinator: remote.id,
					members: [remote],
				},
			],
			selections: [
				{ session: remote.id, room: 'other' },
				{ session: agent.id, room: 'r' },
			],
			posts,
			deliveries: [
				{ post: 'post', recipient: lead.id, state: 'pending' },
			],
		});
		db.close();

		using reopened = open_database(db.filename);
		expect(() =>
			apply_schema(reopened, 'collaboration', 2, ''),
		).toThrow('version 3');
		expect(() => handoff_channels(reopened, 'other')).toThrow(
			/destination/i,
		);
		expect(handoff_channels(reopened, 'target')).toEqual(snapshot);
		expect(
			reopened
				.prepare('SELECT id FROM room_posts ORDER BY rowid')
				.values(),
		).toEqual(posts.map(({ id }) => [id]));
	},
);

test('malformed plan data leaves the legacy store writable and the destination unbound', () => {
	const db = prior_database();
	db.exec("UPDATE room_posts SET plan_json = '' WHERE id = 'post'");
	expect(() => handoff_channels(db, 'interrupted')).toThrow();
	db.exec("UPDATE rooms SET name = 'still writable' WHERE id = 'r'");
	db.exec("UPDATE room_posts SET plan_json = NULL WHERE id = 'post'");
	expect(handoff_channels(db, 'retry').rooms[0].name).toBe(
		'still writable',
	);
});
