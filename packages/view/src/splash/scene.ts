// The splash scene: the svarness icon as a neon sign in pixel art. The
// tile's frame lights first, then `›`, `s` and `_`, each flickering as it
// catches, and the sign holds still. It draws at any pixel size: the
// terminal sends it as an image where it can and as blocks where it
// can't.
import { rgb, type Rgb } from './color.ts';
import {
	icon_colors,
	icon_flicker,
	icon_lit_by,
	icon_parts,
	icon_tile,
	type IconPart,
} from './icon.ts';
import { light_layer, type LightLayer, type Point } from './light.ts';

// Pixels in one terminal cell.
export type CellSize = { width: number; height: number };

// The scene's pixels in one cell, for a terminal whose cells are `cell`
// screen pixels: about 3 screen pixels to a scene pixel, and a sign_side
// number of them where the cell's width allows, so every pixel of the
// art is the same size on screen.
export function art_cell(cell: CellSize): CellSize {
	const fits = [3, 2, 4].find((pixels) => cell.width % pixels === 0);

	const across = fits
		? cell.width / fits
		: Math.max(2, Math.round(cell.width / 3));

	return {
		width: across,
		height: Math.round((cell.height / cell.width) * across),
	};
}

// Space left round the tile for its glow, as a part of the tile's side.
const margin = 0.16;
const sign_side = 1 + margin * 2;

// The most rows the sign takes, and the fewest pixels its tile can have
// across and still read.
const most_rows = 13;
const least_tile = 18;

// The scene's size for `columns` cells of `cell` pixels, or undefined when
// the tile doesn't fit. Whole cells, so it lines up with the text.
export function splash_size(columns: number, cell: CellSize) {
	const tile = Math.min(
		(columns * cell.width) / sign_side,
		(most_rows * cell.height) / sign_side,
	);

	if (tile < least_tile) return undefined;
	const across = Math.ceil((sign_side * tile) / cell.width);
	const rows = Math.ceil((sign_side * tile) / cell.height);

	return {
		columns: across,
		rows,
		width: Math.round(across * cell.width),
		height: Math.round(rows * cell.height),
		// The tile's side, in pixels.
		tile,
	};
}

export type SplashSize = NonNullable<ReturnType<typeof splash_size>>;

// A seeded random number, 0 to 1, the same for the same `seed`.
function chance(seed: number) {
	const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;

	return value - Math.floor(value);
}

// How bright a part is at `time`: off, catching with a flicker, then
// steady.
function brightness(part: IconPart, index: number, time: number) {
	const since = time - part.lights_at;

	if (since < 0) return 0;

	if (since >= icon_flicker) return 1;

	return chance(index * 53 + Math.floor(since * 24)) < 0.45
		? 0.2
		: 0.85;
}

// How much whiter a part burns deep inside.
const heat = 0.3;

export class SplashScene {
	readonly size: SplashSize;
	time = 0;
	// Counts up each time the pixels change.
	frame = 0;
	#background: Rgb;
	#layers: LightLayer[];
	// The tile's inside: 1 where its fill shows.
	#tile: Uint8Array;
	#pixels: Uint8Array;
	// The brightnesses the pixels were last drawn from.
	#drawn_from = '';

	constructor(
		size: SplashSize,
		background: string,
		options: { animate?: boolean } = {},
	) {
		this.size = size;
		this.#background = rgb(background);
		this.#pixels = new Uint8Array(size.width * size.height * 4);
		const scale = size.tile / icon_tile.side;
		// The tile sits in the middle of its cells.
		const left = (size.width - size.tile) / 2;
		const top = (size.height - size.tile) / 2;

		const place = ([x, y]: Point): Point => [
			left + x * scale,
			top + y * scale,
		];

		this.#layers = icon_parts.map((part) =>
			light_layer(
				part.paths.map((path) => path.map(place)),
				{
					color: rgb(icon_colors[part.color]),
					// Never thinner than a pixel and a half, or it breaks up.
					thickness:
						part.thickness && Math.max(part.thickness * scale, 1.5),
					glow: size.tile * 0.04,
				},
				size.width,
				size.height,
			),
		);
		this.#tile = this.#fill_tile(left, top, scale);

		if (options.animate === false) this.time = icon_lit_by;
	}

	// The pixels inside the tile's rounded square.
	#fill_tile(left: number, top: number, scale: number) {
		const { width, height, tile } = this.size;
		const filled = new Uint8Array(width * height);
		const radius = icon_tile.radius * scale;
		const half = tile / 2 - radius;

		for (let y = 0; y < height; y++)
			for (let x = 0; x < width; x++) {
				const dx = Math.abs(x + 0.5 - left - tile / 2) - half;
				const dy = Math.abs(y + 0.5 - top - tile / 2) - half;

				const distance =
					Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
					Math.min(Math.max(dx, dy), 0);

				if (distance <= radius) filled[y * width + x] = 1;
			}

		return filled;
	}

	// True once every part is lit, so the caller can stop ticking.
	get done() {
		return this.time >= icon_lit_by;
	}

	step(seconds: number) {
		this.time += Math.min(seconds, 0.1);
	}

	// The current moment as RGBA pixels. The same array each time, and
	// only redrawn when a part's brightness has changed: compare `frame`.
	render(): Uint8Array {
		const levels = icon_parts.map((part, i) =>
			brightness(part, i, this.time),
		);

		if (levels.join() === this.#drawn_from) return this.#pixels;
		this.#drawn_from = levels.join();
		this.frame++;
		const light = this.#ground(levels[0]);
		const { width } = this.size;

		// Glow first, so every part's own pixels sit on top of all of it.
		this.#layers.forEach((layer, i) =>
			add_glow(light, width, layer, levels[i]),
		);
		this.#layers.forEach((layer, i) =>
			add_core(light, width, layer, levels[i]),
		);

		for (let p = 0, i = 0; i < light.length; p += 4, i += 3) {
			for (let c = 0; c < 3; c++)
				this.#pixels[p + c] = Math.round(
					Math.min(light[i + c], 1) * 255,
				);

			this.#pixels[p + 3] = 255;
		}

		return this.#pixels;
	}

	// The background, with the tile filled in as bright as its frame.
	#ground(frame_level: number) {
		const light = new Float32Array(this.#tile.length * 3);
		const tile = rgb(icon_colors.tile);

		for (let i = 0; i < this.#tile.length; i++) {
			const amount = this.#tile[i] * frame_level;

			for (let c = 0; c < 3; c++)
				light[i * 3 + c] =
					this.#background[c] +
					(tile[c] - this.#background[c]) * amount;
		}

		return light;
	}
}

// Visits the layer's pixels: `at` is the pixel's place in the layer,
// `to` its place in the canvas's light.
function each_pixel(
	layer: LightLayer,
	width: number,
	visit: (at: number, to: number) => void,
) {
	for (let y = 0; y < layer.height; y++)
		for (let x = 0; x < layer.width; x++)
			visit(
				y * layer.width + x,
				((layer.top + y) * width + layer.left + x) * 3,
			);
}

// Adds a part's glow as light: it brightens what is there, never past
// full, so it shows on a dark theme and fades away on a light one.
function add_glow(
	light: Float32Array,
	width: number,
	layer: LightLayer,
	level: number,
) {
	if (level === 0) return;
	each_pixel(layer, width, (at, to) => {
		const glow = layer.halo[at] * level;

		if (glow === 0) return;

		for (let c = 0; c < 3; c++)
			light[to + c] += (1 - light[to + c]) * layer.color[c] * glow;
	});
}

// Puts a part's own pixels over what is there, whiter deep inside.
function add_core(
	light: Float32Array,
	width: number,
	layer: LightLayer,
	level: number,
) {
	if (level === 0) return;
	each_pixel(layer, width, (at, to) => {
		if (!layer.core[at]) return;
		const white = layer.heat[at] * heat * level;

		for (let c = 0; c < 3; c++) {
			const color = layer.color[c] + (1 - layer.color[c]) * white;

			light[to + c] += (color - light[to + c]) * level;
		}
	});
}
