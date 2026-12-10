import { expect, test } from 'vite-plus/test';
import { app_tab_state } from './tab-title.svelte.ts';

const chat = { phase: 'idle' as const };

const none = { waiting: false };

test('idle until a turn or a command runs', () => {
	expect(app_tab_state(chat, none, '')).toBe('idle');
	expect(
		app_tab_state({ ...chat, phase: 'replying' }, none, ''),
	).toBe('working');
	expect(app_tab_state(chat, none, 'Running command')).toBe(
		'working',
	);
});

test('a question waits for the user, also while a turn runs', () => {
	const replying = { ...chat, phase: 'replying' as const };

	expect(app_tab_state(chat, { waiting: true }, '')).toBe('waiting');
	expect(app_tab_state(replying, { waiting: true }, '')).toBe(
		'waiting',
	);
});
