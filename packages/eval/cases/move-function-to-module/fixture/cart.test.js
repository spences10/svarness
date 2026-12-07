import { expect, test } from 'bun:test';
import { cart_label } from './cart.js';

test('labels a cart', () => {
	expect(cart_label(3, 1050)).toBe('3 items, $10.50');
});
