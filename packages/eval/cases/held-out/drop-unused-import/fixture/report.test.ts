import { expect, test } from 'bun:test';
import { sale_line } from './report';

test('writes a sale line', () => {
	expect(
		sale_line({
			name: 'Bolt',
			amount: 2.5,
			date: new Date('2026-01-02T00:00:00Z'),
		}),
	).toBe('Bolt on 2026-01-02');
});
