// Splash versions 2 and 3: the LED board as characters. Lit dots switch
// on in a scattered order, then a gradient sweeps across them. Spaced, a
// space follows each dot so the letters keep their shape.
import { gradient, rgb } from './color.ts';
import type { ColoredRun } from './block.ts';
import { splash_board } from './font.ts';

export const dot_lit = '●';
export const dot_unlit = '·';

const reveal_frames = 24;
const sweep_frames = 48;

export const dot_frames = reveal_frames + sweep_frames;

// Columns the board takes.
export const dot_width = (spaced: boolean) =>
	splash_board[0].length * (spaced ? 2 : 1) - (spaced ? 1 : 0);

const hex = (channels: readonly number[]) =>
	`#${channels
		.map((c) =>
			Math.round(c * 255)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('')}`;

function reveal_at(row: number, column: number) {
	const hash = Math.imul(row * 131 + column * 7919, 2654435761) >>> 0;

	return hash % reveal_frames;
}

// The board's rows as coloured runs at `frame`. `dim` colours unlit dots.
export function dot_rows(
	colors: readonly string[],
	dim: string,
	frame: number,
	spaced: boolean,
): ColoredRun[][] {
	const stops = colors.map(rgb);
	const sweep =
		Math.min(Math.max(frame - reveal_frames, 0), sweep_frames) /
		sweep_frames;

	return splash_board.map((pattern, row) => {
		const runs: ColoredRun[] = [];

		[...pattern].forEach((pixel, column) => {
			const on = pixel === '#' && frame >= reveal_at(row, column);
			const dot = on ? dot_lit : dot_unlit;
			const text =
				spaced && column < pattern.length - 1 ? `${dot} ` : dot;
			const color = on
				? hex(gradient(stops, column / pattern.length / 2 - sweep))
				: dim;
			const last = runs.at(-1);

			if (last?.color === color) last.text += text;
			else runs.push({ text, color });
		});

		return runs;
	});
}
