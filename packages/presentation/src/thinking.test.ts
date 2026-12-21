import { expect, test } from 'vite-plus/test';
import { format_elapsed } from './format.ts';
import { thinking_header } from './thinking.ts';

const measure = (text: string) => text.length;

test('collapsed shows the time and the latest non-empty line, cut to the width', () => {
	expect(format_elapsed(4200)).toBe('4s');
	expect(format_elapsed(75_000)).toBe('1m 15s');
	expect(
		thinking_header(
			'one\ntwo  words\n\n',
			4200,
			true,
			false,
			60,
			measure,
		),
	).toBe('Thinking… 4s · two words');
	expect(
		thinking_header('a'.repeat(100), 2000, false, false, 28, measure),
	).toBe('Thought for 2s · ' + 'a'.repeat(10) + '…');
});

test('expanded shows only the header', () => {
	expect(
		thinking_header('plan', 2000, false, true, 60, measure),
	).toBe('Thought for 2s');
});

test('collapsed header strips inline markdown', () => {
	expect(
		thinking_header(
			'**Writing root PACKAGES.md link**',
			2000,
			false,
			false,
			80,
			measure,
		),
	).toBe('Thought for 2s · Writing root PACKAGES.md link');
});
