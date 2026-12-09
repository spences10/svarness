// Splash version 1: the name in half-block letters, coloured by a
// gradient that sweeps across it.
import { gradient, rgb } from './color.ts';

// Each letter is three rows of half blocks, so six pixels tall.
const letters: Record<string, readonly [string, string, string]> = {
	S: ['█▀▀▀', '▀▀▀█', '▀▀▀▀'],
	V: ['█   █', ' █ █ ', '  ▀  '],
	A: ['▄▀▀▄', '█▀▀█', '▀  ▀'],
	R: ['█▀▀▄', '█▀█ ', '▀  ▀'],
	N: ['█▄ █', '█ ▀█', '▀  ▀'],
	E: ['█▀▀▀', '█▀▀ ', '▀▀▀▀'],
};

export const block_logo: readonly string[] = [0, 1, 2].map((row) =>
	[...'SVARNESS'].map((letter) => letters[letter][row]).join(' '),
);

// Frames for one sweep.
export const block_frames = 48;

// One run of characters in one colour, as #rrggbb.
export type ColoredRun = { text: string; color: string };

const hex = (channels: readonly number[]) =>
	`#${channels
		.map((c) =>
			Math.round(Math.min(Math.max(c, 0), 1) * 255)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('')}`;

// The logo's rows as coloured runs at `frame`.
export function block_rows(
	colors: readonly string[],
	frame: number,
): ColoredRun[][] {
	const stops = colors.map(rgb);
	const shift = frame / block_frames;
	const width = block_logo[0].length;

	return block_logo.map((row) => {
		const runs: ColoredRun[] = [];

		[...row].forEach((char, column) => {
			const color = hex(
				gradient(stops, column / width / 1.5 - shift),
			);

			const last = runs.at(-1);

			if (last && (char === ' ' || last.color === color))
				last.text += char;
			else runs.push({ text: char, color });
		});

		return runs;
	});
}
