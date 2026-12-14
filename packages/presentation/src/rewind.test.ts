import { describe, expect, test } from 'vite-plus/test';
import { clip_line, rewind_actions } from './rewind.ts';

describe('clip_line', () => {
	test('puts the text on one line', () => {
		expect(clip_line('  fix\n the   greeting ', 40)).toBe(
			'fix the greeting',
		);
	});

	test('ends a long line in an ellipsis within the width', () => {
		expect(clip_line('abcdefghij', 5)).toBe('abcd…');
		expect(clip_line('abcde', 5)).toBe('abcde');
	});
});

test('Enter is the first rewind action, and each action has one key', () => {
	expect(rewind_actions[0].key).toBe('Enter');
	expect(rewind_actions[0].action).toBe('files');

	expect(new Set(rewind_actions.map((a) => a.key)).size).toBe(3);
});
