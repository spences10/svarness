import { expect, test } from 'bun:test';
import { Settings } from './settings.svelte';

test('the denylist setting is saved and rebuilds the guardrails policy', () => {
	const data = new Map<string, string>([['deny', '*.csv']]);

	const settings = new Settings(
		{
			getSetting: (key) => data.get(key),
			setSetting: (key, value) => {
				if (value === undefined) data.delete(key);
				else data.set(key, value);
			},
		},
		'/w',
	);

	expect(settings.guardrails.denied('/w/a.csv', '/w')).toBe(true);
	expect(settings.guardrails.denied('/w/.git/config', '/w')).toBe(
		true,
	);
	settings.set('deny', '!.git, *.sqlite');
	expect(data.get('deny')).toBe('!.git, *.sqlite');
	expect(settings.guardrails.denied('/w/a.csv', '/w')).toBe(false);
	expect(settings.guardrails.denied('/w/.git/config', '/w')).toBe(
		false,
	);
	expect(settings.guardrails.denied('/w/db.sqlite', '/w')).toBe(true);
	expect(settings.guardrails.denied('/w/.env', '/w')).toBe(true);
});

test('outside writes are reviewed by default; the setting lets them follow the edit mode', () => {
	const data = new Map<string, string>();

	const store = {
		getSetting: (key: string) => data.get(key),
		setSetting: (key: string, value: string | undefined) => {
			if (value === undefined) data.delete(key);
			else data.set(key, value);
		},
	};

	const settings = new Settings(store, '/w');
	expect(
		settings.guardrails.always_review('/elsewhere/a', '/w'),
	).toBe(true);
	settings.set('outside_writes', 'mode');
	expect(data.get('outside_writes')).toBe('mode');
	expect(
		settings.guardrails.always_review('/elsewhere/a', '/w'),
	).toBe(false);
	expect(settings.guardrails.always_review('/w/a', '/w')).toBe(false);
	// Saved across launches; unknown values fall back to the default.
	expect(new Settings(store, '/w').outside_writes).toBe('mode');
	data.set('outside_writes', 'never');
	expect(
		new Settings(store, '/w').guardrails.always_review('/x', '/w'),
	).toBe(true);
});
