import { expect, test } from 'vite-plus/test';
import { nudge_away, nudge_home, nudge_still } from './nudge.ts';

test('a push sends the shape away from the pointer, harder the nearer it is', () => {
	const near = nudge_still();
	const far = nudge_still();

	nudge_away(near, 2, 0, 10, 100);
	nudge_away(far, 0, -8, 10, 100);

	expect(near).toMatchObject({ vx: 80, vy: 0 });
	expect(far.vx).toBe(0);
	expect(far.vy).toBeCloseTo(-20);
});

test('a pointer out of reach, or right on the shape, pushes nothing', () => {
	const shape = nudge_still();

	nudge_away(shape, 10, 0, 10, 100);
	nudge_away(shape, 0, 0, 10, 100);

	expect(shape).toEqual(nudge_still());
});

test('the spring never lets the shape past its limit and brings it home to rest', () => {
	const shape = nudge_still();
	let furthest = 0;
	let steps = 0;

	nudge_away(shape, 1, 1, 10, 500);

	while (nudge_home(shape, 1 / 24, 4)) {
		furthest = Math.max(furthest, Math.hypot(shape.x, shape.y));

		if (++steps > 240)
			throw new Error('the shape never came to rest');
	}

	expect(furthest).toBeGreaterThan(1);
	expect(furthest).toBeLessThanOrEqual(4.0001);
	expect(shape).toEqual(nudge_still());
	// Home in well under two seconds.
	expect(steps).toBeLessThan(48);
});

test('a shape at home stays there', () => {
	const shape = nudge_still();

	expect(nudge_home(shape, 0.1, 4)).toBe(false);
	expect(shape).toEqual(nudge_still());
});
