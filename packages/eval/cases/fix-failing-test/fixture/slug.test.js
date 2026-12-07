import { expect, test } from 'bun:test';
import { slugify } from './slug.js';

test('lower-cases the title', () => {
	expect(slugify('Hello World')).toBe('hello-world');
});

test('collapses runs of spaces into one dash', () => {
	expect(slugify('a   b')).toBe('a-b');
});

test('drops punctuation', () => {
	expect(slugify('Hi, there!')).toBe('hi-there');
});
