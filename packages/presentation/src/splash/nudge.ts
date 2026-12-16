export type Nudge = { x: number; y: number; vx: number; vy: number };

export const nudge_still = (): Nudge => ({
	x: 0,
	y: 0,
	vx: 0,
	vy: 0,
});

const spring_pull = 140;
const spring_drag = 11;

const slice = 1 / 120;

const near = 0.3;
const slow = 3;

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
