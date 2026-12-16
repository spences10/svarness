import type { Rgb } from './color.ts';

export type Point = readonly [number, number];

export type LightLayer = {
	color: Rgb;
	left: number;
	top: number;
	width: number;
	height: number;
	core: Uint8Array;
	heat: Uint8Array;
	halo: Float32Array;
};

export type LightStyle = {
	color: Rgb;
	thickness?: number;
	glow: number;
};

type Segment = {
	ax: number;
	ay: number;
	dx: number;
	dy: number;
	length: number;
};

const segments_of = (paths: readonly (readonly Point[])[]) =>
	paths.flatMap((path) =>
		path.slice(1).map((to, i): Segment => {
			const [ax, ay] = path[i];
			const dx = to[0] - ax;
			const dy = to[1] - ay;

			return { ax, ay, dx, dy, length: dx * dx + dy * dy || 1 };
		}),
	);

function distance_to(
	segments: readonly Segment[],
	x: number,
	y: number,
) {
	let best = Infinity;

	for (const { ax, ay, dx, dy, length } of segments) {
		const along = Math.min(
			Math.max(((x - ax) * dx + (y - ay) * dy) / length, 0),
			1,
		);

		const px = x - ax - dx * along;
		const py = y - ay - dy * along;

		best = Math.min(best, px * px + py * py);
	}

	return Math.sqrt(best);
}

function within_outline(
	segments: readonly Segment[],
	x: number,
	y: number,
) {
	let crossings = 0;

	for (const { ax, ay, dx, dy } of segments) {
		if (ay > y === ay + dy > y) continue;

		if (x < ax + ((y - ay) / dy) * dx) crossings++;
	}

	return crossings % 2 === 1;
}

const glow_steps = 10;

function glow_at(distance: number, glow: number) {
	const smooth =
		0.42 * Math.exp(-distance / (glow * 0.4)) +
		0.16 * Math.exp(-distance / (glow * 1.5));

	return Math.round(smooth * glow_steps) / glow_steps;
}

export function light_layer(
	paths: readonly (readonly Point[])[],
	style: LightStyle,
	width: number,
	height: number,
): LightLayer {
	const reach = (style.thickness ?? 0) / 2 + style.glow * 4;
	const xs = paths.flatMap((path) => path.map(([x]) => x));
	const ys = paths.flatMap((path) => path.map(([, y]) => y));
	const left = Math.max(0, Math.floor(Math.min(...xs) - reach));
	const top = Math.max(0, Math.floor(Math.min(...ys) - reach));
	const right = Math.min(width, Math.ceil(Math.max(...xs) + reach));
	const bottom = Math.min(height, Math.ceil(Math.max(...ys) + reach));
	const across = Math.max(0, right - left);
	const down = Math.max(0, bottom - top);
	const segments = segments_of(paths);
	const { thickness } = style;

	const outside = (x: number, y: number) => {
		const edge = distance_to(segments, x, y);

		if (thickness !== undefined) return edge - thickness / 2;

		return within_outline(segments, x, y) ? -edge : edge;
	};

	const layer: LightLayer = {
		color: style.color,
		left,
		top,
		width: across,
		height: down,
		core: new Uint8Array(across * down),
		heat: new Uint8Array(across * down),
		halo: new Float32Array(across * down),
	};

	for (let y = 0; y < down; y++)
		for (let x = 0; x < across; x++) {
			const d = outside(left + x + 0.5, top + y + 0.5);
			const i = y * across + x;

			if (d > 0) layer.halo[i] = glow_at(d, style.glow);
			else {
				layer.core[i] = 1;
				layer.heat[i] = d < -style.glow * 0.4 ? 1 : 0;
			}
		}

	return layer;
}
