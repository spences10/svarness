import { expect, test } from 'bun:test';
import { highlight, language_of, token_color } from './highlight';
import { themes } from './theme';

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

test('an open block keeps its unstable tail plain', () => {
	const open = highlight('const a = 1;\nconst b', 'typescript', true);
	expect(open.at(-1)?.token).toBeUndefined();
});

test('tokens map to the theme: syntax groups and diff markers', () => {
	const theme = themes[0];
	expect(token_color('keyword', theme)).toBe(theme.syntax.keyword);
	expect(token_color('inserted', theme)).toBe(theme.success);
	expect(token_color('deleted', theme)).toBe(theme.danger);
	expect(token_color(undefined, theme)).toBeUndefined();
});
