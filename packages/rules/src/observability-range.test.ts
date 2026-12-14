import { expect, test } from 'vite-plus/test';
import { observability_range } from './observability-range.ts';

test('the viewer offset travels with the range without shifting its bounds', () => {
	const now = Date.UTC(2026, 0, 31, 12);
	const offset_ms = -5 * 3_600_000;

	expect(observability_range('30d', now, offset_ms)).toEqual({
		from: Date.UTC(2026, 0, 1, 12),
		to: now + 1,
		offset_ms,
	});
});
