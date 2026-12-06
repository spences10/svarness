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
