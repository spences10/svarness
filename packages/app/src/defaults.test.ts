import { expect, test } from 'vite-plus/test';
import { current_defaults, default_changes } from './defaults.ts';

test('records each setting by key with its starting value', () => {
	const { settings, lists } = current_defaults();

	expect(settings.branch_prompt).toBe('on');
	expect(settings.check).toBe('');
	expect(lists.hidden_env?.length).toBeGreaterThan(0);
});

test('matching defaults have no changes', () => {
	const current = current_defaults();

	expect(default_changes(structuredClone(current), current)).toEqual(
		[],
	);
});

test('a changed, added or removed default is a line each way', () => {
	const current = {
		settings: { branch_prompt: 'off', suggest: 'off' },
		lists: { hidden_env: ['*_TOKEN', '*_KEY'] },
	};

	expect(
		default_changes(
			{
				settings: { branch_prompt: 'on', theme: 'Midnight' },
				lists: { hidden_env: ['*_TOKEN'] },
			},
			current,
		),
	).toEqual([
		'- settings.branch_prompt: "on"',
		'- settings.theme: "Midnight"',
		'- lists.hidden_env: ["*_TOKEN"]',
		'+ settings.branch_prompt: "off"',
		'+ settings.suggest: "off"',
		'+ lists.hidden_env: ["*_TOKEN","*_KEY"]',
	]);
});
