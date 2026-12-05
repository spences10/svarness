import { expect, test } from 'bun:test';
import { ago, safe_href, sparkline_points } from './format';

test('small helpers', () => {
	expect(ago(0, 3000)).toBe('3s ago');
	expect(ago(0, 125_000)).toBe('2m ago');
	expect(safe_href('mailto:a@b.c')).toBe('mailto:a@b.c');
	expect(safe_href('javascript:alert(1)')).toBeUndefined();
	expect(safe_href('/relative')).toBeUndefined();
	expect(sparkline_points([1, 3], 10, 10)).toBe('0.0,10.0 10.0,0.0');
});
