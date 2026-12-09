import { apply_schema } from '@svarness/sqlite';
import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';
import { open_settings } from './index.ts';

test('settings are stored, replaced and removed', () => {
	using db = open_database(':memory:');
	const store = open_settings(db);
	expect(store.getSetting('theme')).toBeUndefined();
	store.setSetting('theme', 'dark');
	store.setSetting('theme', 'light');
	store.setSetting('model', 'x');
	store.setSetting('model', undefined);
	expect(store.getSetting('theme')).toBe('light');
	expect(store.getSetting('model')).toBeUndefined();
	// Reopening on the same database keeps the data.
	expect(open_settings(db).getSetting('theme')).toBe('light');
});

test('a newer recorded schema version is refused', () => {
	using db = open_database(':memory:');
	apply_schema(db, 'settings', 9, 'CREATE TABLE settings (x)');
	expect(() => open_settings(db)).toThrow(
		'settings schema is version 9, this build needs 1.',
	);
});
