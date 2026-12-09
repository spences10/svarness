import { describe, expect, test } from 'vite-plus/test';
import { stream_steps } from './pace.ts';

describe('stream_steps', () => {
	test('grows a few words at a time and ends with the whole text', () => {
		expect(stream_steps('one two three four five', 2)).toEqual([
			'one two ',
			'one two three four ',
			'one two three four five',
		]);
	});

	test('keeps the line breaks a directive needs', () => {
		const text = ':::chart(type=bar)\n- core: 36\n- web: 54\n:::\n';
		const steps = stream_steps(text, 1);

		expect(steps.at(-1)).toBe(text);
		expect(steps[0]).toBe(':::chart(type=bar)\n');
	});

	test('streams nothing for an empty reply', () => {
		expect(stream_steps('', 3)).toEqual([]);
	});
});
