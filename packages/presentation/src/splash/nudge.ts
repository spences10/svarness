// A shape the pointer pushes aside and a spring brings home: where it is
// from its place, in pixels, and how fast it is going.
export type Nudge = { x: number; y: number; vx: number; vy: number };

export const nudge_still = (): Nudge => ({
	x: 0,
	y: 0,
	vx: 0,
	vy: 0,
});

// The spring's pull and its drag, per second: it overshoots once, a
// little, and is home in about half a second.
const spring_pull = 140;
const spring_drag = 11;

// The longest step the spring is worked out over, in seconds.
const slice = 1 / 120;

// Below this many pixels from home, and pixels a second, it is home.
const near = 0.3;
const slow = 3;

// Pushes a shape away from the pointer, `away_x` and `away_y` pixels
// from it: hardest when the pointer is on it, not at all past `reach`.
export function nudge_away(
	nudge: Nudge,
	away_x: number,
	away_y: number,
	reach: number,
	kick: number,
) {
	const distance = Math.hypot(away_x, away_y);

	if (distance === 0 || distance >= reach) return;
	const speed = (1 - distance / reach) * kick;

	nudge.vx += (away_x / distance) * speed;
	nudge.vy += (away_y / distance) * speed;
}

// Moves the shape on by `seconds`, never further than `limit` pixels
// from home. False once it is home and still.
export function nudge_home(
	nudge: Nudge,
	seconds: number,
	limit: number,
) {
	for (let left = seconds; left > 0; left -= slice) {
		const dt = Math.min(left, slice);

		nudge.vx +=
			(-spring_pull * nudge.x - spring_drag * nudge.vx) * dt;
		nudge.vy +=
			(-spring_pull * nudge.y - spring_drag * nudge.vy) * dt;
		nudge.x += nudge.vx * dt;
		nudge.y += nudge.vy * dt;
		const far = Math.hypot(nudge.x, nudge.y);

		if (far <= limit) continue;
		// Held at the limit, with what was carrying it past taken off.
		nudge.x *= limit / far;
		nudge.y *= limit / far;
		nudge.vx = nudge.vy = 0;
	}

	if (
		Math.hypot(nudge.x, nudge.y) > near ||
		Math.hypot(nudge.vx, nudge.vy) > slow
	)
		return true;
	nudge.x = nudge.y = nudge.vx = nudge.vy = 0;

	return false;
}
