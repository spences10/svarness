import type { ChatMessage } from '@sth/core';
import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_store } from './index';

test('settings and only displayed transcript fields survive reopening the private state database', () => {
	const state = mkdtempSync(join(tmpdir(), 'sth-storage-'));
	const previous_state = process.env.XDG_STATE_HOME,
		previous_db = process.env.STH_DB_PATH;
	process.env.XDG_STATE_HOME = state;
	delete process.env.STH_DB_PATH;
	try {
		const store = open_store();
		const user = {
			role: 'user',
			text: '  one\n two  ',
			raw: 'not part of transcript',
		} as const;
		const reply = {
			role: 'assistant',
			text: 'Answer\nwith lines',
		} as const;
		try {
			expect(store.getSetting('theme')).toBeUndefined();
			store.setSetting('theme', 'dark');
			store.setSetting('theme', 'light');
			store.setSetting('model', 'x');
			store.setSetting('model', undefined);
			store.save('workspace', 'first', [user]);
			store.save('workspace', 'first', [user, reply]);
		} finally {
			store.close();
		}
		const dir = join(state, 'svelte-terminal-harness'),
			file = join(dir, 'history.db');
		expect(statSync(dir).mode & 0o777).toBe(0o700);
		expect(statSync(file).mode & 0o777).toBe(0o600);
		expect(readFileSync(file).includes(user.raw)).toBe(false);
		const reopened = open_store(file);
		try {
			expect(reopened.getSetting('theme')).toBe('light');
			expect(reopened.getSetting('model')).toBeUndefined();
			expect(reopened.load('workspace', 'first')).toEqual([
				{ role: 'user', text: user.text },
				reply,
			]);
			expect(reopened.list('workspace')).toEqual([
				{
					id: 'first',
					title: 'one two',
					updated: expect.any(Number),
				},
			]);
		} finally {
			reopened.close();
		}
	} finally {
		if (previous_state === undefined)
			delete process.env.XDG_STATE_HOME;
		else process.env.XDG_STATE_HOME = previous_state;
		if (previous_db === undefined) delete process.env.STH_DB_PATH;
		else process.env.STH_DB_PATH = previous_db;
		rmSync(state, { recursive: true, force: true });
	}
});

test('an in-memory store isolates workspaces, skips empty sessions and rejects partial snapshots', () => {
	const prev = process.env.STH_DB_PATH;
	process.env.STH_DB_PATH = ':memory:';
	try {
		const store = open_store();
		try {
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
		} finally {
			store.close();
		}
		const fresh = open_store();
		try {
			expect(fresh.list('elsewhere')).toEqual([]);
		} finally {
			fresh.close();
		}
	} finally {
		if (prev === undefined) delete process.env.STH_DB_PATH;
		else process.env.STH_DB_PATH = prev;
	}
});

test('list bounds recent summaries without truncating the restorable transcript', () => {
	const store = open_store(':memory:');
	try {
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
	} finally {
		store.close();
	}
});
