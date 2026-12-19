import { is_light, type ThemeData } from '../theme/palettes.ts';
import { rgb, type Rgb } from './color.ts';
import {
	icon_colors,
	icon_flicker,
	icon_lit_by,
	icon_parts,
	icon_tile,
	type IconPart,
	type IconTheme,
} from './icon.ts';
import { light_layer, type LightLayer, type Point } from './light.ts';
import {
	nudge_away,
	nudge_home,
	nudge_still,
	type Nudge,
} from './nudge.ts';

export type CellSize = { width: number; height: number };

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

const margin = 0.16;
const sign_side = 1 + margin * 2;

const most_rows = 13;
const least_tile = 18;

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
		tile,
	};
}

export type SplashSize = NonNullable<ReturnType<typeof splash_size>>;

function chance(seed: number) {
	const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;

	return value - Math.floor(value);
}

function brightness(part: IconPart, index: number, time: number) {
	const since = time - part.lights_at;

	if (since < 0) return 0;

	if (since >= icon_flicker) return 1;

	return chance(index * 53 + Math.floor(since * 24)) < 0.45
		? 0.2
		: 0.85;
}

const heat = 0.3;

const push_reach = 0.6;
const push_kick = 1.5;
const push_limit = 0.07;

type Shift = { x: number; y: number };

export class SplashScene {
	readonly size: SplashSize;
	time = 0;
	frame = 0;
	#background: Rgb;
	#fill: Rgb;
	#ink: boolean;
	#layers: LightLayer[];
	#tile: Uint8Array;
	#pixels: Uint8Array;
	#drawn_from = '';
	#nudges: Nudge[] = icon_parts.map(nudge_still);
	#middles: Point[];
	#moving = false;

	constructor(
		size: SplashSize,
		theme: IconTheme & Pick<ThemeData, 'background'>,
		options: { animate?: boolean } = {},
	) {
		const colors = icon_colors(theme);

		this.size = size;
		this.#background = rgb(theme.background);
		this.#fill = rgb(colors.tile);
		this.#ink = is_light(theme.background);
		this.#pixels = new Uint8Array(size.width * size.height * 4);
		const scale = size.tile / icon_tile.side;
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
					color: rgb(colors[part.color]),
					thickness:
						part.thickness && Math.max(part.thickness * scale, 1.5),
					glow: size.tile * 0.04,
				},
				size.width,
				size.height,
			),
		);
		this.#middles = icon_parts.map((part) => {
			const points = part.paths.flat().map(place);
			const xs = points.map(([x]) => x);
			const ys = points.map(([, y]) => y);

			return [
				(Math.min(...xs) + Math.max(...xs)) / 2,
				(Math.min(...ys) + Math.max(...ys)) / 2,
			];
		});
		this.#tile = this.#fill_tile(left, top, scale);

		if (options.animate === false) this.time = icon_lit_by;
	}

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

	get done() {
		return this.time >= icon_lit_by && !this.#moving;
	}

	stir(x: number, y: number) {
		const { tile } = this.size;

		for (let i = 1; i < this.#nudges.length; i++) {
			const nudge = this.#nudges[i];
			const [middle_x, middle_y] = this.#middles[i];

			nudge_away(
				nudge,
				middle_x + nudge.x - x,
				middle_y + nudge.y - y,
				tile * push_reach,
				tile * push_kick,
			);
			this.#moving ||= nudge.vx !== 0 || nudge.vy !== 0;
		}
	}

	step(seconds: number) {
		const dt = Math.min(seconds, 0.1);

		this.time += dt;

		if (!this.#moving) return;
		const limit = this.size.tile * push_limit;

		this.#moving = this.#nudges
			.map((nudge) => nudge_home(nudge, dt, limit))
			.some(Boolean);
	}

	render(): Uint8Array {
		const levels = icon_parts.map((part, i) =>
			brightness(part, i, this.time),
		);

		const shifts = this.#nudges.map((nudge): Shift => ({
			x: Math.round(nudge.x),
			y: Math.round(nudge.y),
		}));

		const drawn_from = JSON.stringify([levels, shifts]);

		if (drawn_from === this.#drawn_from) return this.#pixels;
		this.#drawn_from = drawn_from;
		this.frame++;
		const light = this.#ground(levels[0]);
		const { width } = this.size;

		this.#layers.forEach((layer, i) =>
			add_glow(light, width, layer, levels[i], shifts[i], this.#ink),
		);
		this.#layers.forEach((layer, i) =>
			add_core(light, width, layer, levels[i], shifts[i], this.#ink),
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

	#ground(frame_level: number) {
		const light = new Float32Array(this.#tile.length * 3);
		const tile = this.#fill;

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

function each_pixel(
	light: Float32Array,
	width: number,
	layer: LightLayer,
	shift: Shift,
	visit: (at: number, to: number) => void,
) {
	const height = light.length / 3 / width;

	for (let y = 0; y < layer.height; y++) {
		const row = layer.top + y + shift.y;

		if (row < 0 || row >= height) continue;

		for (let x = 0; x < layer.width; x++) {
			const column = layer.left + x + shift.x;

			if (column < 0 || column >= width) continue;
			visit(y * layer.width + x, (row * width + column) * 3);
		}
	}
}

function add_glow(
	light: Float32Array,
	width: number,
	layer: LightLayer,
	level: number,
	shift: Shift,
	ink: boolean,
) {
	if (level === 0) return;
	each_pixel(light, width, layer, shift, (at, to) => {
		const glow = layer.halo[at] * level;

		if (glow === 0) return;

		for (let c = 0; c < 3; c++)
			light[to + c] += ink
				? (layer.color[c] - light[to + c]) * glow
				: (1 - light[to + c]) * layer.color[c] * glow;
	});
}

function add_core(
	light: Float32Array,
	width: number,
	layer: LightLayer,
	level: number,
	shift: Shift,
	ink: boolean,
) {
	if (level === 0) return;
	each_pixel(light, width, layer, shift, (at, to) => {
		if (!layer.core[at]) return;
		const white = ink ? 0 : layer.heat[at] * heat * level;

		for (let c = 0; c < 3; c++) {
			const color = layer.color[c] + (1 - layer.color[c]) * white;

			light[to + c] += (color - light[to + c]) * level;
		}
	});
}
