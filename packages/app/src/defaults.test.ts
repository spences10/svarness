import { expect, test } from 'vite-plus/test';
import { current_defaults, default_changes } from './defaults.ts';

test('records each setting by key with its starting value', () => {
	const { settings } = current_defaults();

	expect(settings.branch_prompt).toBe('on');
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
			{ settings: { branch_prompt: 'on', theme: 'Midnight' } },
			{ settings: { branch_prompt: 'off', suggest: 'off' } },
		),
	).toEqual([
		'- settings.branch_prompt: "on"',
		'- settings.theme: "Midnight"',
		'+ settings.branch_prompt: "off"',
		'+ settings.suggest: "off"',
	]);
});
