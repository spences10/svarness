import { expect, test } from 'vite-plus/test';
import { highlight, language_of, token_color } from './highlight.ts';
import { themes } from './theme.ts';

test('fence info strings resolve to a language, aliases included', () => {
	expect(language_of('ts title=x')).toBe('typescript');
	expect(language_of('sh')).toBe('bash');
	expect(language_of('nope')).toBeUndefined();
	expect(language_of('constructor')).toBeUndefined();
	expect(language_of(42)).toBeUndefined();
});

test('code splits into token groups that join back to the source', () => {
	const code = 'const n = 1; // x';
	const segments = highlight(code, 'typescript');
	expect(segments.map((s) => s.text).join('')).toBe(code);
	expect(segments.find((s) => s.text === 'const')?.token).toBe(
		'keyword',
	);
	expect(highlight(code, undefined)).toEqual([{ text: code }]);
});

test('an open block colours the line being typed', () => {
	const code = 'const a = 1;\nconst b';
	const open = highlight(code, 'typescript', true);
	expect(open.map((s) => s.text).join('')).toBe(code);
	// The line being typed is coloured, not held back until its newline.
	const second = open.find((s) => s.text === 'const' && s.token);
	expect(second?.token).toBe('keyword');

	const at = (index: number) => {
		let pos = 0;

		for (const seg of open) {
			pos += seg.text.length;

			if (pos > index) return seg;
		}
	};

	expect(at(code.lastIndexOf('\n') + 1)?.token).toBe('keyword');
});

test('tokens map to the theme: syntax groups and diff markers', () => {
	const theme = themes[0];
	expect(token_color('keyword', theme)).toBe(theme.syntax.keyword);
	expect(token_color('inserted', theme)).toBe(theme.success);
	expect(token_color('deleted', theme)).toBe(theme.danger);
	expect(token_color(undefined, theme)).toBeUndefined();
});
