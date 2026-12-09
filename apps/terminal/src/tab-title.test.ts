import { expect, test } from 'vite-plus/test';
import { app_tab_state } from './tab-title.svelte.ts';

const chat = {
	phase: 'idle' as const,
	pending: undefined,
	pending_command: undefined,
	round_limit: undefined,
};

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

test('a review, the round limit or a question waits for the user', () => {
	const replying = { ...chat, phase: 'replying' as const };

	expect(
		app_tab_state(
			// SAFETY: only its presence is read.
			{ ...replying, pending: {} as never },
			none,
			'',
		),
	).toBe('waiting');
	expect(
		app_tab_state({ ...replying, round_limit: 100 }, none, ''),
	).toBe('waiting');
	expect(app_tab_state(replying, { waiting: true }, '')).toBe(
		'waiting',
	);
});
