import type { ChatMessage } from '@sth/core';
import { open_database } from '@sth/sqlite';
import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_history } from './index';

test('only displayed transcript fields survive reopening the database file', () => {
	const dir = mkdtempSync(join(tmpdir(), 'sth-history-'));
	try {
		const file = join(dir, 'state.db');
		const user = {
			role: 'user',
			text: '  one\n two  ',
			raw: 'not part of transcript',
		} as const;
		const reply = {
			role: 'assistant',
			text: 'Answer\nwith lines',
		} as const;
		{
			using db = open_database(file);
			const history = open_history(db);
			history.save('workspace', 'first', [user]);
			history.save('workspace', 'first', [user, reply]);
		}
		expect(readFileSync(file).includes(user.raw)).toBe(false);
		using db = open_database(file);
		const history = open_history(db);
		expect(history.load('workspace', 'first')).toEqual([
			{ role: 'user', text: user.text },
			reply,
		]);
		expect(history.list('workspace')).toEqual([
			{
				id: 'first',
				title: 'one two',
				updated: expect.any(Number),
			},
		]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('an in-memory history isolates workspaces, skips empty sessions and rejects partial snapshots', () => {
	using db = open_database(':memory:');
	const store = open_history(db);
	const id = "a'; DROP TABLE sessions; --",
		workspace = "a' OR '1' = '1";
	const first = { role: 'assistant', text: 'first' } as const;
	const other = { role: 'user', text: 'other' } as const;
	store.save(workspace, id, []);
	expect(store.list(workspace)).toEqual([]);
	expect(store.load(workspace, id)).toBeUndefined();
	store.save(workspace, id, [first]);
	expect(store.load('elsewhere', id)).toBeUndefined();
	store.save('elsewhere', id, [other]);
	expect(() =>
		store.save(workspace, id, [
			other,
			{ role: 'tool', text: 'raw' } as unknown as ChatMessage,
		]),
	).toThrow();
	expect(store.load(workspace, id)).toEqual([first]);
	expect(store.load('elsewhere', id)).toEqual([other]);
	expect(store.list(workspace).map((s) => s.title)).toEqual([
		'first',
	]);
	expect(store.list('elsewhere').map((s) => s.title)).toEqual([
		'other',
	]);
	using fresh = open_database(':memory:');
	expect(open_history(fresh).list('elsewhere')).toEqual([]);
});

test('list bounds recent summaries without truncating the restorable transcript', () => {
	using db = open_database(':memory:');
	const store = open_history(db);
	{
		const messages: ChatMessage[] = [
			{ role: 'user', text: '🐕'.repeat(81) },
		];
		for (let i = 0; i < 101; i++)
			store.save('w', String(i), messages);
		store.save('w', '0', messages);
		const recent = store.list('w');
		expect(recent).toHaveLength(100);
		expect(recent[0]).toEqual({
			id: '0',
			title: '🐕'.repeat(80),
			updated: expect.any(Number),
		});
		expect(recent.some((s) => s.id === '1')).toBe(false);
		expect(store.load('w', '1')).toEqual(messages);
	}
});
