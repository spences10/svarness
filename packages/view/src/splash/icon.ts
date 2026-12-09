// The svarness icon on the splash: a neon `›s_` in a glowing rounded
// square. Each tube lights in turn with a flicker, like a neon sign.
import {
	Canvas,
	polyline,
	rounded_fill,
	rounded_outline,
	type Bounds,
} from './canvas.ts';
import { rgb } from './color.ts';
import { random } from './noise.ts';

// The logo's own colours, as in scripts/make-logo.ts.
const icon_colors = {
	frame: rgb('#9d4dff'),
	inside: rgb('#19103a'),
	chevron: rgb('#00eaff'),
	letter: rgb('#ff00cc'),
	cursor: rgb('#ccff00'),
};

// Points in the icon's own units, 0 to 1 across and down.
const chevron = [
	[0.25, 0.39],
	[0.37, 0.5],
	[0.25, 0.61],
] as const;

const s_curve = [
	[0.59, 0.4],
	[0.555, 0.375],
	[0.505, 0.372],
	[0.463, 0.392],
	[0.452, 0.428],
	[0.473, 0.46],
	[0.515, 0.477],
	[0.556, 0.497],
	[0.578, 0.532],
	[0.566, 0.572],
	[0.522, 0.594],
	[0.474, 0.592],
	[0.437, 0.567],
] as const;

const cursor = [
	[0.65, 0.615],
	[0.76, 0.615],
] as const;

// When each tube lights, in seconds: frame, chevron, letter, cursor.
const ignite = [0.1, 0.5, 0.75, 1] as const;
const flicker_for = 0.35;

// How lit a tube is at `time`: off, flickering, then steady.
function lit(time: number, from: number, seed: number) {
	if (time < from) return 0;

	if (time > from + flicker_for) return 1;
	const next = random(seed + Math.floor(time * 40));

	return next() < 0.55 ? 0.15 : 0.9;
}

// Draws the icon into `box`, a square in pixels.
export function draw_icon(canvas: Canvas, box: Bounds, time: number) {
	const size = box.right - box.left;

	const at = (points: readonly (readonly [number, number])[]) =>
		points.map(
			([x, y]) => [box.left + x * size, box.top + y * size] as const,
		);

	const glow = size * 0.06;

	const reach = {
		left: box.left - glow * 4,
		top: box.top - glow * 4,
		right: box.right + glow * 4,
		bottom: box.bottom + glow * 4,
	};

	const inset = size * 0.06;

	const frame = {
		left: box.left + inset,
		top: box.top + inset,
		right: box.right - inset,
		bottom: box.bottom - inset,
	};

	const frame_on = lit(time, ignite[0], 1);

	canvas.fill_shape(
		rounded_fill(frame, size * 0.2),
		frame,
		icon_colors.inside,
		0.85 * frame_on,
	);
	canvas.neon(
		rounded_outline(frame, size * 0.2, size * 0.018),
		reach,
		icon_colors.frame,
		{ glow, strength: frame_on, hot: 0.2 },
	);

	const tubes = [
		[chevron, icon_colors.chevron, ignite[1]],
		[s_curve, icon_colors.letter, ignite[2]],
		[cursor, icon_colors.cursor, ignite[3]],
	] as const;

	tubes.forEach(([points, color, from], i) => {
		const strength = lit(time, from, 10 + i);

		if (strength === 0) return;
		canvas.neon(polyline(at(points), size * 0.05), box, color, {
			glow: glow * 0.8,
			strength,
			hot: 0.45,
		});
	});
}

// When the icon has finished lighting.
export const icon_lit_by = ignite[3] + flicker_for;
