import { expect, test } from 'bun:test';
import { invoice_line } from './invoice.js';

test('writes a line', () => {
	expect(invoice_line('Bolt', 250)).toBe('Bolt: $2.50');
});
