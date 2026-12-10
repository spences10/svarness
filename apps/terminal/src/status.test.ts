import { expect, test } from 'vite-plus/test';
import type { Conversation } from '@svarness/core';
import { key_hints } from '@svarness/view';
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
	activity: undefined,
	phase: 'replying' satisfies Conversation['phase'],
	round_limit: undefined,
	run_started_at: 1_000,
	...over,
});

test('the composer title carries the running turn time, in step with the clock', () => {
	const at = (ms: number) => () => ms;

	expect(status_text(chat(), '', false, at(5_000))).toBe(
		'Replying… 4s · Esc to stop',
	);

	expect(status_text(chat(), '', false, at(76_000))).toBe(
		'Replying… 1m 15s · Esc to stop',
	);

	expect(
		status_text(
			chat({ activity: 'read_file' }),
			'',
			false,
			at(3_000),
		),
	).toBe('Using read_file · 2s');

	expect(
		status_text(chat({ phase: 'checking' }), '', false, at(3_000)),
	).toBe('Running check… 2s · Esc to stop');
});

test('the time is left off when idle, reverting, or waiting for an answer', () => {
	const clock = () => 9_000;
	const none = { run_started_at: undefined };

	expect(
		status_text(chat({ phase: 'idle', ...none }), '', false, clock),
	).toBe('Ready');

	expect(
		status_text(
			chat({ phase: 'reverting', ...none }),
			'',
			false,
			clock,
		),
	).toBe('Reverting files… Esc to stop');

	expect(status_text(chat(), '', true, clock)).toBe(
		'Review required',
	);

	expect(
		status_text(chat({ round_limit: 8 }), '', false, clock),
	).toStartWith('Continue for another 8 rounds?');
});
