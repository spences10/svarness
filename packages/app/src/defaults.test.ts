import { expect, test } from 'vite-plus/test';
import { current_defaults, default_changes } from './defaults.ts';

test('records each setting by key with its starting value', () => {
	const { settings } = current_defaults();

	expect(settings.auto_name).toBe('on');
	expect(settings.shell_env).toBe('');
});

test('matching defaults have no changes', () => {
	const current = current_defaults();

	expect(default_changes(structuredClone(current), current)).toEqual(
		[],
	);
});

test('a changed, added or removed default is a line each way', () => {
	expect(
		default_changes(
			{ settings: { auto_name: 'on', theme: 'Midnight' } },
			{ settings: { auto_name: 'off', suggest: 'off' } },
		),
	).toEqual([
		'- settings.auto_name: "on"',
		'- settings.theme: "Midnight"',
		'+ settings.auto_name: "off"',
		'+ settings.suggest: "off"',
	]);
});
