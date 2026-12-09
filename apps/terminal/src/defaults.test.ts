import { expect, test } from 'vite-plus/test';
import { current_defaults, default_changes } from './defaults.ts';

test('records each setting by key with its starting value', () => {
	const { settings, lists } = current_defaults();

	expect(settings.edit_mode).toBe('auto');
	expect(settings.check).toBe('');
	expect(lists.denylist?.length).toBeGreaterThan(0);
});

test('matching defaults have no changes', () => {
	const current = current_defaults();

	expect(default_changes(structuredClone(current), current)).toEqual(
		[],
	);
});

test('a changed, added or removed default is a line each way', () => {
	const current = {
		settings: { edit_mode: 'ask', suggest: 'off' },
		lists: { hidden_env: ['*_TOKEN', '*_KEY'] },
	};

	expect(
		default_changes(
			{
				settings: { edit_mode: 'auto', theme: 'Midnight' },
				lists: { hidden_env: ['*_TOKEN'] },
			},
			current,
		),
	).toEqual([
		'- settings.edit_mode: "auto"',
		'- settings.theme: "Midnight"',
		'- lists.hidden_env: ["*_TOKEN"]',
		'+ settings.edit_mode: "ask"',
		'+ settings.suggest: "off"',
		'+ lists.hidden_env: ["*_TOKEN","*_KEY"]',
	]);
});
