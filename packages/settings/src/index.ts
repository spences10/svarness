import { apply_schema } from '@sth/sqlite';
import type { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';

const schema = readFileSync(
	new URL('./schema.sql', import.meta.url),
	'utf8',
);

export type SettingsStore = ReturnType<typeof open_settings>;

export function open_settings(db: Database) {
	apply_schema(db, 'settings', 1, schema);
	const get = db.prepare<{ value: string }, [string]>(
		'SELECT value FROM settings WHERE key = ?',
	);
	const set = db.prepare(
		'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
	);
	const remove = db.prepare('DELETE FROM settings WHERE key = ?');
	return {
		getSetting(key: string): string | undefined {
			return get.get(key)?.value;
		},
		// undefined removes the setting.
		setSetting(key: string, value: string | undefined): void {
			if (value === undefined) remove.run(key);
			else set.run(key, value);
		},
	};
}
