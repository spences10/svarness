import { expect, test } from 'bun:test';
import { greet_user } from './greeting.js';
import { fetch_user } from './users.js';

test('finds a user', () => {
	expect(fetch_user(2)?.name).toBe('Grace');
});

test('greets a user', () => {
	expect(greet_user(1)).toBe('Hello, Ada!');
});
