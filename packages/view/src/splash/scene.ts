// The splash scene: the neon `›s_` icon lights tube by tube, then the
// LEDs of the SVARNESS sign rise from below and drift on a flow field into
// place, a shimmer sweeps across, and it holds still. The mouse stirs the
// LEDs; leave() scatters them. It draws at any pixel size: the terminal
// sends it as an image (kitty or sixel) where it can, the browser twin
// puts it on a canvas.
import { Canvas, circle } from './canvas.ts';
import { gradient, mix, rgb, type Rgb } from './color.ts';
import { board_columns, board_leds, board_rows } from './font.ts';
import { draw_icon, icon_lit_by } from './icon.ts';
import { noise, random } from './noise.ts';

// The theme colours the scene draws with, as #rrggbb.
export type SplashColors = {
	background: string;
	accent: string;
	warning: string;
	success: string;
};

// When each part of the scene happens, in seconds.
export const splash_timing = {
	rise: 0.6,
	arrive: 2.6,
	sweep: [2.6, 3.4],
	tagline: [1.8, 2.7],
	boot_log: 2.6,
	settle: 3.6,
} as const;

// The scene in LED widths: icon, gap, sign, and a margin round it.
const icon_units = 9;
const gap_units = 2;
const width_units = icon_units + gap_units + board_columns + 2;
const height_units = icon_units + 2;

// Pixels in one terminal cell.
export type CellSize = { width: number; height: number };

// What the splash shows: the icon alone, or the icon and the LED sign.
export type SplashLayout = 'icon' | 'sign';

// Rows the icon alone takes, when the width allows.
const icon_rows = 10;

// The scene's size for `columns` cells of `cell` pixels, or undefined when
// it doesn't fit. Whole cells, so the image lines up with the text.
export function splash_size(
	columns: number,
	cell: CellSize,
	layout: SplashLayout = 'sign',
) {
	if (layout === 'icon') return icon_size(columns, cell);

	const pitch = Math.min(
		Math.floor((columns * cell.width) / width_units),
		28,
	);

	if (pitch < 3) return undefined;
	const rows = Math.ceil((height_units * pitch) / cell.height);

	return measured(columns, rows, cell, pitch);
}

// A square just big enough for the icon, `icon_rows` tall.
function icon_size(columns: number, cell: CellSize) {
	const side = Math.min(
		icon_rows * cell.height,
		columns * cell.width,
	);

	const across = Math.ceil(side / cell.width);
	const rows = Math.ceil(side / cell.height);

	if (side < icon_units * 2) return undefined;

	return measured(across, rows, cell, side / (icon_units + 1));
}

const measured = (
	columns: number,
	rows: number,
	cell: CellSize,
	pitch: number,
) => ({
	columns,
	rows,
	width: Math.round(columns * cell.width),
	height: Math.round(rows * cell.height),
	pitch,
});

export type SplashSize = NonNullable<ReturnType<typeof splash_size>>;

type Led = {
	home_x: number;
	home_y: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	alpha: number;
};

const smoothstep = (from: number, to: number, value: number) => {
	const t = Math.min(Math.max((value - from) / (to - from), 0), 1);

	return t * t * (3 - 2 * t);
};

export class SplashScene {
	readonly size: SplashSize;
	readonly canvas: Canvas;
	time = 0;
	#leds: Led[];
	#next: () => number;
	#palette: Rgb[];
	#background: Rgb;
	#icon: { left: number; top: number; right: number; bottom: number };
	#leaving = false;
	// When nothing is left moving: sooner for the icon alone.
	#settle_at: number;
	// Seconds the scene keeps ticking after a stir.
	#stirred = 0;

	constructor(
		size: SplashSize,
		colors: SplashColors,
		options: {
			animate?: boolean;
			seed?: number;
			layout?: SplashLayout;
		} = {},
	) {
		this.size = size;
		this.canvas = new Canvas(size.width, size.height);
		this.#next = random(options.seed ?? 1);
		this.#background = rgb(colors.background);
		this.#palette = [
			colors.accent,
			colors.warning,
			colors.success,
		].map(rgb);
		const { pitch } = size;
		const icon_only = options.layout === 'icon';

		const left = icon_only
			? (size.width - icon_units * pitch) / 2
			: (size.width - (width_units - 2) * pitch) / 2;

		const top = (size.height - icon_units * pitch) / 2;

		this.#icon = {
			left,
			top,
			right: left + icon_units * pitch,
			bottom: top + icon_units * pitch,
		};
		this.#leds = icon_only
			? []
			: this.#place(
					left + (icon_units + gap_units) * pitch,
					(size.height - board_rows * pitch) / 2,
				);
		this.#settle_at = icon_only
			? icon_lit_by + 0.2
			: splash_timing.settle;

		if (options.animate === false) this.#finish();
	}

	#place(left: number, top: number): Led[] {
		const { pitch, width, height } = this.size;

		return board_leds
			.filter((led) => led.lit)
			.map(({ column, row }) => {
				const home_x = left + (column + 0.5) * pitch;
				const home_y = top + (row + 0.5) * pitch;

				return {
					home_x,
					home_y,
					x: home_x + (this.#next() - 0.5) * width * 0.4,
					y: height + this.#next() * height * 0.8,
					vx: 0,
					vy: -height * (0.4 + this.#next() * 0.6),
					alpha: 1,
				};
			});
	}

	// Jump to the end: everything lit and in place, nothing moving.
	#finish() {
		this.time = this.#settle_at;

		for (const led of this.#leds) {
			led.x = led.home_x;
			led.y = led.home_y;
			led.vx = led.vy = 0;
		}
	}

	// True once nothing moves, so the caller can stop ticking.
	get done() {
		return (
			this.time >= this.#settle_at &&
			this.#stirred <= 0 &&
			!this.#leaving
		);
	}

	// Push the LEDs near a pixel away; they spring back.
	stir(x: number, y: number) {
		const { pitch } = this.size;
		const reach = pitch * 5;

		for (const led of this.#leds) {
			const dx = led.x - x;
			const dy = led.y - y;
			const distance = Math.hypot(dx, dy);

			if (distance > reach || distance === 0) continue;
			const push = (1 - distance / reach) * pitch * 30;

			led.vx += (dx / distance) * push;
			led.vy += (dy / distance) * push;
		}

		this.#stirred = 1.5;
	}

	// Scatter the LEDs and fade them out.
	leave() {
		this.#leaving = true;
	}

	step(seconds: number) {
		const dt = Math.min(seconds, 0.05);

		this.time += dt;
		this.#stirred -= dt;

		if (this.time < splash_timing.rise) return;

		for (const led of this.#leds) this.#move(led, dt);
	}

	#move(led: Led, dt: number) {
		const { pitch } = this.size;

		const pull = this.#leaving
			? 0
			: smoothstep(
					splash_timing.rise,
					splash_timing.arrive,
					this.time,
				);

		const angle =
			noise(led.x / pitch / 4, led.y / pitch / 4 + this.time * 0.6) *
			Math.PI *
			4;

		const flow = pitch * (this.#leaving ? 60 : 40 * (1 - pull));
		const spring = 70 * pull;
		const lift = this.#leaving ? pitch * 40 : 0;

		led.vx +=
			((led.home_x - led.x) * spring + Math.cos(angle) * flow) * dt;
		led.vy +=
			((led.home_y - led.y) * spring +
				Math.sin(angle) * flow -
				lift) *
			dt;
		const damping = Math.exp(-dt * (3 + 9 * pull));

		led.vx *= damping;
		led.vy *= damping;
		led.x += led.vx * dt;
		led.y += led.vy * dt;

		if (this.#leaving) led.alpha = Math.max(0, led.alpha - dt * 1.4);
	}

	// Draws the current moment and returns it as RGBA pixels.
	render(): Uint8Array {
		this.canvas.fill(this.#background);
		draw_icon(
			this.canvas,
			this.#icon,
			this.#leaving ? 0 : Math.min(this.time, icon_lit_by + 1),
		);

		if (this.time >= splash_timing.rise)
			for (const led of this.#leds) this.#draw_led(led);

		return this.canvas.to_pixels();
	}

	#draw_led(led: Led) {
		if (led.alpha <= 0) return;
		const { pitch } = this.size;
		const radius = pitch * 0.36;
		const reach = radius + pitch * 1.4;

		this.canvas.neon(
			circle(led.x, led.y, radius),
			{
				left: led.x - reach,
				top: led.y - reach,
				right: led.x + reach,
				bottom: led.y + reach,
			},
			this.#led_color(led),
			{ glow: pitch * 0.35, strength: led.alpha, hot: 0.3 },
		);
	}

	#led_color(led: Led): Rgb {
		const [from, to] = splash_timing.sweep;
		const sweep = smoothstep(from, to, this.time);
		const across = led.home_x / this.size.width;
		const base = gradient(this.#palette, across * 0.6 - sweep * 0.6);

		const band = Math.exp(
			-(((across - sweep * 1.2 + 0.1) / 0.08) ** 2),
		);

		const shine = this.time < to ? band * 0.6 : 0;

		return mix(base, [1, 1, 1], shine);
	}
}
