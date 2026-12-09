import { expect, test } from 'vite-plus/test';
import { remember } from './remember.ts';

test('builds once per key and drops the oldest past the limit', () => {
	const cache = new Map<string, number>();
	let built = 0;

	const make = () => ++built;
	expect(remember(cache, 'a', make, 1)).toBe(1);
	expect(remember(cache, 'a', make, 1)).toBe(1);
	remember(cache, 'b', make, 1);
	remember(cache, 'c', make, 1);
	expect(cache.has('a')).toBe(false);
	expect(built).toBe(3);
});
