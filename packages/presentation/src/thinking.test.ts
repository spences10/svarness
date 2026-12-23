import { expect, test } from 'vite-plus/test';
import { format_elapsed } from './format.ts';
import { thinking_header, thinking_heading } from './thinking.ts';

const measure = (text: string) => text.length;

test('a heading is a finished line of bold text, not the notes around it', () => {
	expect(thinking_heading('Wait, check keys.\nWidgets?')).toBe(
		undefined,
	);
	expect(thinking_heading('**Reading fi')).toBe(undefined);
	expect(thinking_heading('**Note** this is prose')).toBe(undefined);
	expect(
		thinking_heading('**Reading files**\n\nNotes\n\n**Running te'),
	).toBe('Reading files');
	expect(
		thinking_heading(
			'**Reading files**\nNotes\n **Running tests** \n',
		),
	).toBe('Running tests');
});

test('folded history shows the time and latest non-empty line, clipped to the row', () => {
	expect(format_elapsed(4200)).toBe('4s');
	expect(format_elapsed(75_000)).toBe('1m 15s');
	expect(
		thinking_header('one\ntwo  words\n\n', 4200, {
			open: false,
			width: 80,
			measure,
		}),
	).toBe('Thought for 4s · two words');
	expect(
		thinking_header('a'.repeat(100), 2000, {
			open: false,
			width: 28,
			measure,
		}),
	).toBe('Thought for 2s · ' + 'a'.repeat(10) + '…');
});

test('expanded shows only the header', () => {
	expect(
		thinking_header('plan', 2000, { open: true, width: 60, measure }),
	).toBe('Thought for 2s');
});

test('collapsed header strips inline markdown', () => {
	expect(
		thinking_header('**Writing root PACKAGES.md link**', 2000, {
			open: false,
			width: 80,
			measure,
		}),
	).toBe('Thought for 2s · Writing root PACKAGES.md link');
});
