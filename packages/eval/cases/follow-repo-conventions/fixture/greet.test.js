import { expect, test } from 'bun:test';
import { greet } from './greet.js';

test('greets by name', () => {
	expect(greet('Ada')).toBe('Hello, Ada!');
});
