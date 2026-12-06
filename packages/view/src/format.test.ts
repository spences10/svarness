import { expect, test } from 'bun:test';
import { ago, sparkline_points } from './format';

test('small helpers', () => {
	expect(ago(0, 3000)).toBe('3s ago');
	expect(ago(0, 125_000)).toBe('2m ago');
	expect(sparkline_points([1, 3], 10, 10)).toBe('0.0,10.0 10.0,0.0');
});
