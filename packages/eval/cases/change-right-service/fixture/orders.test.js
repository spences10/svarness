import { expect, test } from 'bun:test';
import { order_body, order_subject } from './orders.js';

test('subject confirms the order', () => {
	expect(order_subject({ id: 7, status: 'confirmed' })).toBe(
		'Order confirmed',
	);
});

test('body names the order', () => {
	expect(order_body({ id: 7 })).toContain('order 7');
});
