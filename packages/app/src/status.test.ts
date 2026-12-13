import type { Conversation } from '@svarness/core';
import { key_hints } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { key_hint, status_text } from './status.ts';

test('the key line is the shared list for the terminal', () => {
	expect(key_hint(true, false)).toBe(
		key_hints('terminal', { idle: true }),
	);

	expect(key_hint(false, true)).toBe(
		key_hints('terminal', { idle: false, pins: true }),
	);

	expect(key_hint(true, false, true)).toStartWith(
		'Tab take suggestion · / commands',
	);
});

type Chat = Parameters<typeof status_text>[0];

const chat = (over: Partial<Chat> = {}): Chat => ({
	phase: 'replying' satisfies Conversation['phase'],
	run_started_at: 1_000,
	...over,
});

test('the composer title carries the running turn time, in step with the clock', () => {
	const at = (ms: number) => () => ms;

	expect(status_text(chat(), '', at(5_000))).toBe('Working… 4s');
	expect(status_text(chat(), '', at(76_000))).toBe('Working… 1m 15s');

	expect(
		status_text(chat({ phase: 'checking' }), '', at(3_000)),
	).toBe('Reviewing changes… 2s · Esc to stop');
});

test('the time is left off when idle or reverting', () => {
	const clock = () => 9_000;
	const none = { run_started_at: undefined };

	expect(
		status_text(chat({ phase: 'idle', ...none }), '', clock),
	).toBe('Ready');

	expect(
		status_text(chat({ phase: 'reverting', ...none }), '', clock),
	).toBe('Reverting files… Esc to stop');
});
