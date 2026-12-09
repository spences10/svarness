// A canvas of light for the splash: colours add up, so overlapping glows
// brighten like real light. Shapes are drawn from their distance to each
// pixel, so edges are smooth at any resolution.
import type { Rgb } from './color.ts';

// Distance from a pixel to a shape; negative inside it.
export type Distance = (x: number, y: number) => number;

// A box to visit, in pixels.
export type Bounds = {
	left: number;
	top: number;
	right: number;
	bottom: number;
};

export class Canvas {
	readonly width: number;
	readonly height: number;
	readonly light: Float32Array;
	readonly pixels: Uint8Array;

	constructor(width: number, height: number) {
		this.width = width;
		this.height = height;
		this.light = new Float32Array(width * height * 3);
		this.pixels = new Uint8Array(width * height * 4);
	}

	fill(color: Rgb) {
		for (let i = 0; i < this.light.length; i += 3) {
			this.light[i] = color[0];
			this.light[i + 1] = color[1];
			this.light[i + 2] = color[2];
		}
	}

	// Visits every pixel of `bounds` inside the canvas.
	#each(
		bounds: Bounds,
		visit: (x: number, y: number, i: number) => void,
	) {
		const top = Math.max(0, Math.floor(bounds.top));

		const bottom = Math.min(
			this.height - 1,
			Math.ceil(bounds.bottom),
		);

		const left = Math.max(0, Math.floor(bounds.left));
		const right = Math.min(this.width - 1, Math.ceil(bounds.right));

		for (let y = top; y <= bottom; y++)
			for (let x = left; x <= right; x++)
				visit(x + 0.5, y + 0.5, (y * this.width + x) * 3);
	}

	// A neon stroke: a solid core where the distance is below zero, with a
	// whiter centre, and light falling off over `glow` pixels around it.
	neon(
		distance: Distance,
		bounds: Bounds,
		color: Rgb,
		options: { glow: number; strength?: number; hot?: number },
	) {
		const strength = options.strength ?? 1;
		const hot = options.hot ?? 0.35;

		this.#each(bounds, (x, y, i) => {
			const d = distance(x, y);
			// Coverage of the core, softened over one pixel.
			const core = Math.min(Math.max(0.5 - d, 0), 1);
			const halo = d > 0 ? Math.exp(-d / options.glow) * 0.55 : 0.55;

			for (let c = 0; c < 3; c++) {
				const centre = color[c] + (1 - color[c]) * hot * core;

				this.light[i + c] +=
					(centre * core + color[c] * halo * (1 - core)) * strength;
			}
		});
	}

	// A filled shape blended over what is there, edges softened.
	fill_shape(
		distance: Distance,
		bounds: Bounds,
		color: Rgb,
		amount = 1,
	) {
		this.#each(bounds, (x, y, i) => {
			const cover =
				Math.min(Math.max(0.5 - distance(x, y), 0), 1) * amount;

			for (let c = 0; c < 3; c++)
				this.light[i + c] += (color[c] - this.light[i + c]) * cover;
		});
	}

	// The light as 8-bit RGBA.
	to_pixels(): Uint8Array {
		for (let p = 0, i = 0; p < this.pixels.length; p += 4, i += 3) {
			for (let c = 0; c < 3; c++)
				this.pixels[p + c] = Math.round(
					Math.min(Math.max(this.light[i + c], 0), 1) * 255,
				);

			this.pixels[p + 3] = 255;
		}

		return this.pixels;
	}
}

// Distance to a line segment.
export function segment(
	ax: number,
	ay: number,
	bx: number,
	by: number,
): (x: number, y: number) => number {
	const dx = bx - ax;
	const dy = by - ay;
	const length = dx * dx + dy * dy || 1;

	return (x, y) => {
		const t = Math.min(
			Math.max(((x - ax) * dx + (y - ay) * dy) / length, 0),
			1,
		);

		return Math.hypot(x - ax - dx * t, y - ay - dy * t);
	};
}

// A stroke of `width` along the points.
export function polyline(
	points: readonly (readonly [number, number])[],
	width: number,
): Distance {
	const parts = points
		.slice(1)
		.map(([x, y], i) => segment(points[i][0], points[i][1], x, y));

	return (x, y) => {
		let nearest = Infinity;

		for (const part of parts) nearest = Math.min(nearest, part(x, y));

		return nearest - width / 2;
	};
}

// The outline of a rounded rectangle, `width` thick.
export function rounded_outline(
	box: Bounds,
	radius: number,
	width: number,
): Distance {
	const cx = (box.left + box.right) / 2;
	const cy = (box.top + box.bottom) / 2;
	const hx = (box.right - box.left) / 2 - radius;
	const hy = (box.bottom - box.top) / 2 - radius;

	return (x, y) => {
		const qx = Math.abs(x - cx) - hx;
		const qy = Math.abs(y - cy) - hy;
		const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
		const inside = Math.min(Math.max(qx, qy), 0);

		return Math.abs(outside + inside - radius) - width / 2;
	};
}

// The inside of a rounded rectangle.
export function rounded_fill(box: Bounds, radius: number): Distance {
	const cx = (box.left + box.right) / 2;
	const cy = (box.top + box.bottom) / 2;
	const hx = (box.right - box.left) / 2 - radius;
	const hy = (box.bottom - box.top) / 2 - radius;

	return (x, y) => {
		const qx = Math.abs(x - cx) - hx;
		const qy = Math.abs(y - cy) - hy;

		return (
			Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
			Math.min(Math.max(qx, qy), 0) -
			radius
		);
	};
}

// Distance to a circle's edge.
export const circle =
	(cx: number, cy: number, radius: number): Distance =>
	(x, y) =>
		Math.hypot(x - cx, y - cy) - radius;

// RGBA pixels with each pair of rows averaged into one: square pixels
// drawn 2 by 4 a cell become the 2 by 2 that block drawing takes.
export function halve_rows(
	pixels: Uint8Array,
	width: number,
	height: number,
): Uint8Array {
	const row = width * 4;
	const half = new Uint8Array(row * Math.floor(height / 2));

	for (let y = 0; y < half.length / row; y++)
		for (let x = 0; x < row; x++)
			half[y * row + x] =
				(pixels[2 * y * row + x] + pixels[(2 * y + 1) * row + x]) >>
				1;

	return half;
}
