import { expect, test } from 'vite-plus/test';
import { composer_lines } from './composer-lines.ts';

test('composer ranges refer to the original draft, including delimiters and UTF-16 offsets', () => {
	const draft =
		'🦉 ``a`b`` `c`\n````ts example\n```\n`code`\n````\n`';

	const lines = composer_lines(draft);

	expect(lines.map((l) => l.kind)).toEqual([
		'text',
		'open',
		'code',
		'code',
		'close',
		'text',
	]);
	expect(lines[0].inline).toEqual([
		{ start: 3, end: 10, marker: '``' },
		{ start: 11, end: 14, marker: '`' },
	]);
	expect(lines[3]).toMatchObject({
		language: 'ts',
		marker: '````',
		inline: [],
	});
	expect(lines[5].inline).toEqual([
		{ start: 0, end: 1, marker: '`', unclosed: true },
	]);

	for (const { start, text } of lines)
		expect(draft.slice(start, start + text.length)).toBe(text);
});
