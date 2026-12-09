// The classic Doom fire, in Svelte's orange: heat rises from the bottom
// row, cooling and drifting sideways at random.
import { mix, rgb, type Rgb } from './color.ts';

const levels = 36;

const stops: readonly Rgb[] = [
	[0, 0, 0],
	rgb('#7a1600'),
	rgb('#ff3e00'),
	rgb('#ff9c3a'),
	rgb('#ffe2b3'),
];

// The fire's colour for a heat from 0 to 1.
export function fire_color(heat: number): Rgb {
	const scaled = Math.min(Math.max(heat, 0), 1) * (stops.length - 1);
	const index = Math.min(Math.floor(scaled), stops.length - 2);

	return mix(stops[index], stops[index + 1], scaled - index);
}

export class Fire {
	readonly width: number;
	readonly height: number;
	readonly heat: Uint8Array;
	#next: () => number;

	constructor(width: number, height: number, next: () => number) {
		this.width = width;
		this.height = height;
		this.heat = new Uint8Array(width * height);
		this.#next = next;
	}

	// One step. `source` is the bottom row's heat, 0 to 1.
	step(source: number) {
		const { width, height, heat } = this;
		const base = (height - 1) * width;

		for (let x = 0; x < width; x++)
			heat[base + x] = Math.round(
				source * (levels - 1) * (0.7 + 0.3 * this.#next()),
			);

		for (let y = 1; y < height; y++)
			for (let x = 0; x < width; x++) this.#spread(x, y);
	}

	#spread(x: number, y: number) {
		const { width, heat } = this;
		const from = y * width + x;
		const cooling = Math.floor(this.#next() * 3);
		const drift = Math.floor(this.#next() * 3) - 1;
		const to = Math.min(Math.max(x + drift, 0), width - 1);

		heat[(y - 1) * width + to] = Math.max(
			heat[from] - (cooling & 1),
			0,
		);
	}

	// The heat at a pixel, 0 to 1.
	at(x: number, y: number) {
		return this.heat[y * this.width + x] / (levels - 1);
	}
}
