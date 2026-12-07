import { expect, test } from 'bun:test';
import { format_range } from './format.js';

test('labels a range', () => {
	expect(format_range(2, 10, 25)).toBe('11-20 of 25');
});

test('stops at the last item', () => {
	expect(format_range(3, 10, 25)).toBe('21-25 of 25');
});
