import { expect, test } from 'bun:test';
import { shipping_body, shipping_subject } from './shipping.js';

test('subject says shipped', () => {
	expect(shipping_subject({ id: 7, status: 'shipped' })).toBe(
		'Order shipped',
	);
});

test('body names the order', () => {
	expect(shipping_body({ id: 7 })).toContain('Order 7');
});
