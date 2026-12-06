import { expect, test } from 'bun:test';
import { ago, meter_text, sparkline_points } from './format';

test('small helpers', () => {
	expect(ago(0, 3000)).toBe('3s ago');
	expect(ago(0, 125_000)).toBe('2m ago');
	expect(sparkline_points([1, 3], 10, 10)).toBe('0.0,10.0 10.0,0.0');
});

test('the context meter reads used, window and percent', () => {
	expect(
		meter_text({
			used: 42_300,
			window: 200_000,
			percent: 21,
			warn: false,
		}),
	).toBe('42k / 200k · 21%');

	expect(
		meter_text({ used: 850, window: 8000, percent: 11, warn: false }),
	).toBe('850 / 8.0k · 11%');
});
