import type { Conversation } from '@svarness/core';
import { hint_text } from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';
import { clip_label, key_hints, status_text } from './status.ts';

test('clipping a title keeps joined emoji together and reserves the ellipsis cell', () => {
	expect(clip_label('👨‍👩‍👧 family', 3)).toBe('👨‍👩‍👧…');
});

test('the composer hints follow the current turn', () => {
	expect(hint_text(key_hints({ idle: true }))).toBe(
		'/ commands   ^G compose   ^T thinking   ^Z undo   F2 settings   ^C ^C quit',
	);
	expect(
		hint_text(
			key_hints({ idle: true, suggestion: true, pins: true }),
		),
	).toStartWith('Tab take suggestion   ^X unpin   / commands');
	expect(hint_text(key_hints({ idle: false }))).toBe(
		'Enter queue   Ctrl+Enter now   Esc stop   / commands   ^G compose   ^T thinking   F2 settings',
	);
});

type Chat = Parameters<typeof status_text>[0];

const chat = (over: Partial<Chat> = {}): Chat => ({
	phase: 'replying' satisfies Conversation['phase'],
	run_started_at: 1_000,
	messages: [],
	activity: undefined,
	...over,
});

test('the composer title carries the running turn time, in step with the clock', () => {
	const at = (ms: number) => () => ms;

	expect(status_text(chat(), '', at(5_000))).toBe('Working… 4s');
	expect(status_text(chat(), '', at(76_000))).toBe('Working… 1m 15s');

	expect(
		status_text(chat({ phase: 'checking' }), '', at(3_000)),
	).toBe('Reviewing changes… 2s  Esc to stop');
});

test('tool status times the current activity without repeating long tool names', () => {
	const status = (name: string) =>
		status_text(
			chat({ activity: { name, started_at: 4_000 } }),
			'',
			() => 5_000,
		);

	expect(status('read')).toBe('Reading files… 1s');
	expect(status('mcp__chrome_devtools__take_screenshot')).toBe(
		'Running tool… 1s',
	);
});

test('the time is left off when idle or reverting', () => {
	const clock = () => 9_000;
	const none = { run_started_at: undefined };

	expect(
		status_text(chat({ phase: 'idle', ...none }), '', clock),
	).toBe('Ready');

	expect(
		status_text(chat({ phase: 'reverting', ...none }), '', clock),
	).toBe('Reverting files…  Esc to stop');
});
