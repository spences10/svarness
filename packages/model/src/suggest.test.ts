import { expect, test } from 'vite-plus/test';
import {
	clean_suggestion,
	max_suggestion_chars,
	suggestion_context,
} from './suggest.ts';

test('a long exchange keeps the question and the last 4000 reply characters', () => {
	const context = suggestion_context([
		{ role: 'user', text: '  asked\n' },
		{ role: 'assistant', text: 'Looking into it' },
		{ role: 'user', text: '   ' },
		{ role: 'assistant', text: 'x'.repeat(10_000) + 'END\n' },
	]);

	expect(context?.user).toBe('asked');
	expect(context?.reply).toBe('x'.repeat(3997) + 'END');
});

test('strip wrapping quotes, not quotes within a suggestion', () => {
	for (const text of ['`run the tests`', '“run the tests”'])
		expect(clean_suggestion(text)).toBe('run the tests');
	expect(clean_suggestion('why does "flush" fail')).toBe(
		'why does "flush" fail',
	);
});

test('discard empty suggestions and cap long ones', () => {
	for (const text of ['', '   \n  ', '""'])
		expect(clean_suggestion(text)).toBeUndefined();
	expect(clean_suggestion('a'.repeat(300))).toHaveLength(
		max_suggestion_chars,
	);
});
