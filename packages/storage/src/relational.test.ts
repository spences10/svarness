import type { ChatMessage } from '@sth/core';
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_store } from './index';

const user = (text: string): ChatMessage => ({ role: 'user', text });
const answer = (text: string): ChatMessage => ({
	role: 'assistant',
	text,
});

function with_database(
	run: (store: ReturnType<typeof open_store>, db: Database) => void,
) {
	const dir = mkdtempSync(join(tmpdir(), 'sth-relational-'));
	try {
		const path = join(dir, 'history.db');
		using store_db = new Database(path, { create: true });
		const store = open_store(path);
		try {
			run(store, store_db);
		} finally {
			store.close();
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('append preserves existing turn and message rows, including irregular turn boundaries', () => {
	with_database((store, db) => {
		const history = [
			answer('opening'),
			answer('still opening'),
			user('question'),
			answer('reply'),
		];
		store.save('w', 's', history);
		const rows = db.query<
			{ turn_id: number; id: number; turn: number; message: number },
			[]
		>(`SELECT t.id AS turn_id, m.id, t.ordinal AS turn, m.ordinal AS message
			FROM turns t JOIN messages m ON t.id = m.turn_id ORDER BY t.ordinal, m.ordinal`);
		const before = rows.all();
		// Identical integer IDs alone could mask a delete/reinsert of the last rows.
		db.run(`CREATE TRIGGER no_message_delete BEFORE DELETE ON messages BEGIN SELECT RAISE(ABORT, 'delete'); END;
			CREATE TRIGGER no_message_update BEFORE UPDATE ON messages BEGIN SELECT RAISE(ABORT, 'update'); END;`);
		const appended = [
			...history,
			answer('more'),
			user('next'),
			user('final'),
		];
		store.save('w', 's', appended);
		const after = rows.all();
		expect(after.slice(0, before.length)).toEqual(before);
		expect(after.map(({ turn, message }) => [turn, message])).toEqual(
			[
				[0, 0],
				[0, 1],
				[1, 0],
				[1, 1],
				[1, 2],
				[2, 0],
				[3, 0],
			],
		);
		expect(store.load('w', 's')).toEqual(appended);
	});
});

test('replacement trims a suffix and atomically rolls back metadata, rows and search on write failure', () => {
	with_database((store, db) => {
		const first = user('unchanged');
		store.save('w', 's', [
			first,
			answer('obsolete'),
			user('discarded'),
		]);
		const kept = [first, answer('replacement')];
		store.save('w', 's', kept);
		expect(store.load('w', 's')).toEqual(kept);
		for (const gone of ['obsolete', 'discarded'])
			expect(store.list('w', gone)).toEqual([]);
		const summary = store.list('w', 'replacement');
		expect(summary).toHaveLength(1);
		db.run(`CREATE TRIGGER fail_message BEFORE INSERT ON messages WHEN new.text = 'fail'
			BEGIN SELECT RAISE(ABORT, 'forced write failure'); END;`);
		expect(() =>
			store.save('w', 's', [user('provisional'), answer('fail')]),
		).toThrow('forced write failure');
		expect(store.load('w', 's')).toEqual(kept);
		expect(store.list('w', 'replacement')).toEqual(summary);
		expect(store.list('w', 'provisional')).toEqual([]);
	});
});

test('search finds older sessions by literal prefix terms and title without crossing workspaces', () => {
	const store = open_store(':memory:');
	try {
		store.save('w', 'old', [
			user('ticket'),
			answer('Needle haystack'),
			answer('Needles hay'),
		]);
		store.save('another', 'fresh', [
			user('outside'),
			answer('needle haystack'),
		]);
		for (let i = 0; i < 101; i++)
			store.save('w', `new${i}`, [user('recent')]);
		store.save('w', 'fresh', [user('literal * punctuation')]);
		expect(store.list('w', ' ').some(({ id }) => id === 'old')).toBe(
			false,
		);
		expect(
			store.list('w', '"NEED* hay"').map(({ id }) => id),
		).toEqual(['old']);
		expect(store.list('w', '*').map(({ id }) => id)).toEqual([
			'fresh',
		]);
		expect(store.list('w', 'needle OR missing')).toEqual([]);
		expect(store.list('w', 'recent')).toHaveLength(100);
	} finally {
		store.close();
	}
});
