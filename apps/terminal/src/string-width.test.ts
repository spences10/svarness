import { expect, test } from 'vite-plus/test';
import { string_width } from './string-width.ts';

test('counts terminal cells, not characters', () => {
	expect(string_width('hello')).toBe(5);
	expect(string_width('日本語')).toBe(6);
	expect(string_width('한글')).toBe(4);
});

test('emoji are two cells, joined sequences one glyph', () => {
	expect(string_width('🌍')).toBe(2);
	expect(string_width('👨‍👩‍👧')).toBe(2);
	expect(string_width('🇸🇪')).toBe(2);
});

test('combining marks and ANSI escapes take no cells', () => {
	expect(string_width('é')).toBe(1);
	expect(string_width('\u001b[31mred\u001b[0m')).toBe(3);
	expect(string_width('')).toBe(0);
});
