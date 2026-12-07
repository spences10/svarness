import { expect, test } from 'bun:test';
import { bound, format_price } from './utils.js';

test('bounds', () => {
	expect(bound(5, 0, 3)).toBe(3);
});

test('formats a price', () => {
	expect(format_price(1999)).toBe('$19.99');
});
