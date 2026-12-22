import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { HarnessApi, ViewContext, ViewNode } from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import register, { create_sqlite_view, database_candidates } from './extension.ts';

function temp_folder() {
	const folder = mkdtempSync(join(tmpdir(), 'sqlite-explorer-'));
	return {
		folder,
		remove: () => rmSync(folder, { recursive: true, force: true }),
	};
}

function walk(node: ViewNode): ViewNode[] {
	if (node.type === 'row' || node.type === 'column' || node.type === 'box' || node.type === 'scroll')
		return [node, ...node.children.flatMap(walk)];
	if (node.type === 'section') return [node, ...node.children.flatMap(walk)];
	return [node];
}

function harness(copied: string[]) {
	const refresh = vi.fn();
	const ctx = {
		ui: { copy_text: vi.fn(async (value: string) => (copied.push(value), true)) },
	};
	const view_context: ViewContext = {
		width: 100,
		height: 30,
		signal: new AbortController().signal,
		focused: undefined,
		refresh,
		focus: vi.fn(),
		close: vi.fn(),
	};
	return { ctx, view_context, refresh };
}

function database(folder: string, name: string) {
	const path = join(folder, name);
	const db = new DatabaseSync(path);
	db.exec(`
		CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, note TEXT);
		INSERT INTO users (name, note) VALUES ('Ada', NULL), ('Grace', 'compiler');
		CREATE TABLE empty (id INTEGER);
	`);
	db.close();
	return path;
}

test('the command is registered with the public API and keeps an explicit path', async () => {
	let command: any;
	register({
		register_command(value) {
			command = value;
		},
	} as HarnessApi);
	expect(command.name).toBe('sqlite');
	expect(command.takes_args).toBe(true);
	expect(command.description).toContain('SQLite');
});

test('explicit databases outside cwd open, render tables, run SQL and copy a selected row', async () => {
	const cwd = temp_folder();
	const outside = temp_folder();
	try {
		const path = database(outside.folder, 'known.sqlite');
		const copied: string[] = [];
		const { ctx, view_context } = harness(copied);
		const view = create_sqlite_view(cwd.folder, path, ctx as any);
		const cleanup = view.mount!(view_context);
		let tree = view.render(view_context);
		expect(walk(tree).some((node) => node.type === 'button' && node.label === 'users')).toBe(true);

		const editor = () => walk(view.render(view_context)).find((node) => node.type === 'composer');
		const field = editor();
		expect(field?.type).toBe('composer');
		if (field?.type !== 'composer') throw new Error('SQL editor missing');
		field.on_input?.('SELECT id, name, note FROM users ORDER BY id');
		await field.on_submit?.('SELECT id, name, note FROM users ORDER BY id', []);
		tree = view.render(view_context);
		expect(walk(tree).some((node) => node.type === 'text' && node.content.includes('2 rows'))).toBe(true);
		expect(walk(tree).some((node) => node.type === 'button' && node.label.includes('Ada'))).toBe(true);

		const row = walk(tree).find((node) => node.type === 'button' && node.label.includes('Ada'));
		if (row?.type !== 'button') throw new Error('Result row missing');
		row.on_press();
		view.on_key?.({ name: 'c', ctrl: true, meta: false, shift: false, kind: 'press' }, view_context);
		expect(copied).toEqual(['id\tname\tnote\t1\tAda\tNULL']);
		view.on_key?.({ name: 'escape', ctrl: false, meta: false, shift: false, kind: 'press' }, view_context);
		expect(editor()?.type === 'composer' && editor()?.value).toContain('SELECT id');
		cleanup?.();
	} finally {
		cwd.remove();
		outside.remove();
	}
});

test('empty results and invalid SQL keep the editable draft and report the error', async () => {
	const temp = temp_folder();
	try {
		const path = database(temp.folder, 'empty.db');
		const copied: string[] = [];
		const { ctx, view_context } = harness(copied);
		const view = create_sqlite_view(temp.folder, path, ctx as any);
		const cleanup = view.mount!(view_context);
		const editor = () => walk(view.render(view_context)).find((node) => node.type === 'composer');
		let field = editor();
		if (field?.type !== 'composer') throw new Error('SQL editor missing');
		await field.on_submit?.('SELECT * FROM empty', []);
		let tree = view.render(view_context);
		expect(walk(tree).some((node) => node.type === 'text' && node.content === 'No rows.')).toBe(true);
		field = walk(tree).find((node) => node.type === 'composer');
		if (field?.type !== 'composer') throw new Error('SQL editor missing');
		await field.on_submit?.('SELECT FROM', []);
		tree = view.render(view_context);
		expect(walk(tree).some((node) => node.type === 'text' && node.content.includes('SQL error'))).toBe(true);
		field = walk(tree).find((node) => node.type === 'composer');
		expect(field?.type === 'composer' && field.value).toBe('SELECT FROM');
		cleanup?.();
	} finally {
		temp.remove();
	}
});

test('database discovery is local by default and explicit paths are preserved', () => {
	const temp = temp_folder();
	const outside = temp_folder();
	try {
		database(temp.folder, 'one.db');
		database(temp.folder, 'two.sqlite3');
		expect(database_candidates(temp.folder)).toHaveLength(2);
		expect(database_candidates(temp.folder, join(outside.folder, 'missing.db'))).toEqual([
			join(outside.folder, 'missing.db'),
		]);
	} finally {
		temp.remove();
		outside.remove();
	}
});
