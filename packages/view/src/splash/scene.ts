// The splash scene: an LED sign that powers on like a CRT, its lit LEDs
// rising out of a fire and drifting on a flow field into place, then a
// shimmer, bloom and scanlines that fade, after which it holds still. The
// mouse stirs the LEDs; leave() scatters them. The terminal draws the
// pixels with OpenTUI's supersampling, the browser twin on a canvas.
import { gradient, mix, rgb, type Rgb } from './color.ts';
import { Fire, fire_color } from './fire.ts';
import { board_columns, board_leds, board_rows } from './font.ts';
import { noise, random } from './noise.ts';

// The theme colours the scene draws with, as #rrggbb.
export type SplashColors = {
	background: string;
	border: string;
	accent: string;
	warning: string;
	success: string;
};

// When each part of the scene happens, in seconds.
export const splash_timing = {
	crt: 0.55,
	fire_source: 1.1,
	fire_out: 2,
	arrive: 2.2,
	sweep: [2.2, 3.2],
	scanlines_out: 3.2,
	tagline: [1.5, 2.4],
	boot_log: 2.3,
	settle: 3.4,
} as const;

// Pixels per terminal cell, across and down, with OpenTUI's supersampling.
export const cell_pixels = 2;

// The scene's size in pixels for `columns` cells, or undefined when the
// board doesn't fit.
export function splash_size(columns: number) {
	const width = columns * cell_pixels;
	const pitch = Math.min(4, Math.floor((width - 4) / board_columns));

	if (pitch < 2) return undefined;
	const height = (board_rows + 2) * pitch;

	return {
		width,
		height: Math.ceil(height / cell_pixels) * cell_pixels,
		pitch,
	};
}

type Led = {
	home_x: number;
	home_y: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	lit: boolean;
	alpha: number;
};

const smoothstep = (from: number, to: number, value: number) => {
	const t = Math.min(Math.max((value - from) / (to - from), 0), 1);

	return t * t * (3 - 2 * t);
};

export class SplashScene {
	readonly width: number;
	readonly height: number;
	readonly pitch: number;
	readonly pixels: Uint8Array;
	time = 0;
	#leds: Led[];
	#fire: Fire;
	#next: () => number;
	#light: Float32Array;
	#palette: Rgb[];
	#background: Rgb;
	#lens: Rgb;
	#leaving = false;
	// Seconds the scene keeps ticking after a stir.
	#stirred = 0;

	constructor(
		size: { width: number; height: number; pitch: number },
		colors: SplashColors,
		options: { animate?: boolean; seed?: number } = {},
	) {
		this.width = size.width;
		this.height = size.height;
		this.pitch = size.pitch;
		this.pixels = new Uint8Array(this.width * this.height * 4);
		this.#light = new Float32Array(this.width * this.height * 3);
		this.#next = random(options.seed ?? 1);
		this.#fire = new Fire(this.width, this.height, this.#next);
		this.#background = rgb(colors.background);
		this.#lens = mix(this.#background, rgb(colors.border), 0.55);
		this.#palette = [
			colors.accent,
			colors.warning,
			colors.success,
		].map(rgb);
		this.#leds = this.#place();

		if (options.animate === false) this.#finish();
	}

	#place(): Led[] {
		const left = (this.width - board_columns * this.pitch) / 2;
		const top = this.pitch;

		return board_leds.map(({ column, row, lit }) => {
			const home_x = left + (column + 0.5) * this.pitch;
			const home_y = top + (row + 0.5) * this.pitch;

			return {
				home_x,
				home_y,
				x: home_x + (this.#next() - 0.5) * this.width * 0.6,
				y: this.height + this.#next() * this.height * 0.6,
				vx: 0,
				vy: -this.height * (0.5 + this.#next()),
				lit,
				alpha: 1,
			};
		});
	}

	// Jump to the end: everything in place, nothing moving.
	#finish() {
		this.time = splash_timing.settle;

		for (const led of this.#leds) {
			led.x = led.home_x;
			led.y = led.home_y;
			led.vx = led.vy = 0;
		}
	}

	// True once nothing moves, so the caller can stop ticking.
	get done() {
		return (
			this.time >= splash_timing.settle &&
			this.#stirred <= 0 &&
			!this.#leaving
		);
	}

	// Push the lit LEDs near a pixel away; they spring back.
	stir(x: number, y: number) {
		const reach = this.pitch * 5;

		for (const led of this.#leds) {
			if (!led.lit) continue;
			const dx = led.x - x;
			const dy = led.y - y;
			const distance = Math.hypot(dx, dy);

			if (distance > reach || distance === 0) continue;
			const push = (1 - distance / reach) * this.pitch * 30;

			led.vx += (dx / distance) * push;
			led.vy += (dy / distance) * push;
		}

		this.#stirred = 1.5;
	}

	// Scatter the lit LEDs and fade them out.
	leave() {
		this.#leaving = true;
	}

	step(seconds: number) {
		const dt = Math.min(seconds, 0.05);

		this.time += dt;
		this.#stirred -= dt;

		if (this.time < splash_timing.fire_out)
			this.#fire.step(this.time < splash_timing.fire_source ? 1 : 0);

		for (const led of this.#leds) if (led.lit) this.#move(led, dt);
	}

	#move(led: Led, dt: number) {
		const pull = this.#leaving
			? 0
			: smoothstep(0.3, splash_timing.arrive, this.time);

		const angle =
			noise(led.x * 0.05, led.y * 0.05 + this.time * 0.6) *
			Math.PI *
			4;

		const flow = this.pitch * (this.#leaving ? 60 : 40 * (1 - pull));
		const spring = 70 * pull;

		led.vx +=
			((led.home_x - led.x) * spring + Math.cos(angle) * flow) * dt;
		led.vy +=
			((led.home_y - led.y) * spring +
				Math.sin(angle) * flow -
				(this.#leaving ? this.pitch * 40 : 0)) *
			dt;
		const damping = Math.exp(-dt * (3 + 9 * pull));

		led.vx *= damping;
		led.vy *= damping;
		led.x += led.vx * dt;
		led.y += led.vy * dt;

		if (this.#leaving) led.alpha = Math.max(0, led.alpha - dt * 1.4);
	}

	// Draws the current moment into `pixels` (RGBA) and returns them.
	render(): Uint8Array {
		this.#light.fill(0);
		this.#fill(this.#background);
		this.#draw_fire();
		this.#draw_lenses();

		for (const led of this.#leds) if (led.lit) this.#draw_led(led);
		this.#crt();
		this.#to_pixels();

		return this.pixels;
	}

	#fill(color: Rgb) {
		for (let i = 0; i < this.#light.length; i += 3) {
			this.#light[i] = color[0];
			this.#light[i + 1] = color[1];
			this.#light[i + 2] = color[2];
		}
	}

	#add(x: number, y: number, color: Rgb, amount: number) {
		if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
		const i = (y * this.width + x) * 3;

		this.#light[i] += color[0] * amount;
		this.#light[i + 1] += color[1] * amount;
		this.#light[i + 2] += color[2] * amount;
	}

	#draw_fire() {
		const fade =
			1 - smoothstep(1.2, splash_timing.fire_out, this.time);

		if (fade <= 0) return;

		for (let y = 0; y < this.height; y++)
			for (let x = 0; x < this.width; x++) {
				const heat = this.#fire.at(x, y);

				if (heat > 0) this.#add(x, y, fire_color(heat), 0.9 * fade);
			}
	}

	// Every LED position shows a dark lens, lit or not.
	#draw_lenses() {
		const radius = this.pitch * 0.4;

		for (const led of this.#leds)
			this.#disc(led.home_x, led.home_y, radius, this.#lens, 0.8);
	}

	#draw_led(led: Led) {
		const color = this.#led_color(led);
		const radius = this.pitch * 0.42;

		const bloom =
			1 - smoothstep(2.6, splash_timing.settle, this.time) * 0.5;

		this.#glow(
			led.x,
			led.y,
			this.pitch * 1.6,
			color,
			0.5 * bloom * led.alpha,
		);
		this.#disc(led.x, led.y, radius, color, led.alpha);
	}

	#led_color(led: Led): Rgb {
		const [from, to] = splash_timing.sweep;
		const sweep = smoothstep(from, to, this.time);
		const across = led.home_x / this.width;
		const base = gradient(this.#palette, across * 0.6 - sweep * 0.6);

		const band = Math.exp(
			-(((across - sweep * 1.2 + 0.1) / 0.08) ** 2),
		);

		const shine = this.time < to ? band * 0.6 : 0;

		return mix(base, [1, 1, 1], shine);
	}

	// A filled circle, blended over what is there.
	#disc(
		cx: number,
		cy: number,
		radius: number,
		color: Rgb,
		amount: number,
	) {
		for (let y = Math.floor(cy - radius); y <= cy + radius; y++)
			for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
				if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > radius) continue;

				if (x < 0 || y < 0 || x >= this.width || y >= this.height)
					continue;
				const i = (y * this.width + x) * 3;

				for (let c = 0; c < 3; c++)
					this.#light[i + c] +=
						(color[c] - this.#light[i + c]) * amount;
			}
	}

	// Light added around a point, falling off with distance.
	#glow(
		cx: number,
		cy: number,
		radius: number,
		color: Rgb,
		amount: number,
	) {
		for (let y = Math.floor(cy - radius); y <= cy + radius; y++)
			for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
				const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;

				if (d < 1) this.#add(x, y, color, amount * (1 - d) ** 2);
			}
	}

	// Power-on line, opening picture, rolling bar and scanlines.
	#crt() {
		const open = smoothstep(0, splash_timing.crt, this.time);
		const middle = this.height / 2;

		const scan =
			1 - smoothstep(2.4, splash_timing.scanlines_out, this.time);

		const bar = ((this.time - 0.5) % 1.2) / 1.2;

		for (let y = 0; y < this.height; y++) {
			const shown = Math.abs(y + 0.5 - middle) <= open * middle + 0.5;

			const line =
				shown &&
				this.time < splash_timing.crt &&
				Math.abs(y + 0.5 - middle) < 1;

			const rolling =
				this.time > 0.5 &&
				this.time < 2.6 &&
				Math.abs(y / this.height - bar) < 0.06;

			const dim = y % 2 === 1 ? 1 - 0.3 * scan : 1;

			for (let x = 0; x < this.width; x++) {
				const i = (y * this.width + x) * 3;

				for (let c = 0; c < 3; c++) {
					let value = shown
						? this.#light[i + c] * dim
						: this.#background[c] * 0.4;

					if (line) value += 1 - open;

					if (rolling) value += 0.06;
					this.#light[i + c] = value;
				}
			}
		}
	}

	#to_pixels() {
		for (let p = 0, i = 0; p < this.pixels.length; p += 4, i += 3) {
			this.pixels[p] = Math.round(Math.min(this.#light[i], 1) * 255);
			this.pixels[p + 1] = Math.round(
				Math.min(this.#light[i + 1], 1) * 255,
			);
			this.pixels[p + 2] = Math.round(
				Math.min(this.#light[i + 2], 1) * 255,
			);
			this.pixels[p + 3] = 255;
		}
	}
}
