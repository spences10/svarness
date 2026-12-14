import {
	reel_fact_colors,
	type ReelRecording,
	type ReelRow,
} from '@svarness/presentation/reels';
import type { ReelPalette } from './palette.ts';
import type { ReelPicture } from './recording.ts';

// Lit quadrants in reading order. Painting the splash as rectangles
// avoids the seams a font leaves between adjacent block glyphs.
const blocks = new Map([
	['▘', 1],
	['▝', 2],
	['▀', 3],
	['▖', 4],
	['▌', 5],
	['▞', 6],
	['▛', 7],
	['▗', 8],
	['▚', 9],
	['▐', 10],
	['▜', 11],
	['▄', 12],
	['▙', 13],
	['▟', 14],
	['█', 15],
]);

const segmenter = new Intl.Segmenter();

const wide =
	/[\p{Emoji_Presentation}\p{Script=Han}\p{Script=Hangul}\p{Script=Katakana}\p{Script=Hiragana}\uFE0F]/u;

/** The next span always starts at OpenTUI's recorded cell boundary. */
export function glyphs(text: string, cells: number) {
	const chars = /[^\x20-\x7e]/.test(text)
		? Array.from(segmenter.segment(text), (item) => item.segment)
		: text.split('');

	let extra = cells - chars.length;
	let column = 0;

	return chars.map((char) => {
		const offset = column++;

		if (extra > 0 && wide.test(char)) {
			column++;
			extra--;
		}

		return { char, offset };
	});
}

// Splash gradients are already blended into the recording. Map the
// intermediate shades relative to the new background, even on Paper.
function painter(original: ReelPalette, theme: ReelPalette) {
	const swatches = new Map(theme.swatches);

	const light = (hex: string) =>
		(parseInt(hex.slice(1, 3), 16) +
			parseInt(hex.slice(3, 5), 16) +
			parseInt(hex.slice(5, 7), 16)) /
		3;

	const base = light(original.background);
	const range = light(original.text) - base;

	return (hex: string) => {
		if (theme === original) return hex;
		const match = swatches.get(hex.slice(0, 7));

		if (match) return match + hex.slice(7);

		const alpha = Math.min(
			1,
			Math.max(0, (light(hex) - base) / range),
		);

		return `color-mix(in srgb, ${theme.accent} ${alpha * 100}%, ${theme.background})`;
	};
}

function draw_pointer(
	ctx: CanvasRenderingContext2D,
	left: number,
	top: number,
	accent: string,
	click?: number,
) {
	const pointer = new Path2D(
		'M0 0L1 19L6 14L10 23L14 21L10 12L17 12Z',
	);

	ctx.save();
	ctx.translate(left, top);

	if (click) {
		ctx.beginPath();
		ctx.arc(0, 0, 17, 0, Math.PI * 2);
		ctx.fillStyle = `${accent}50`;
		ctx.fill();
		ctx.strokeStyle = accent;
		ctx.lineWidth = 2;
		ctx.stroke();
	}

	ctx.fillStyle = 'white';
	ctx.strokeStyle = '#101724';
	ctx.lineJoin = 'round';
	ctx.lineWidth = 1.6;
	ctx.fill(pointer);
	ctx.stroke(pointer);
	ctx.restore();
}

function cell_painter(
	ctx: CanvasRenderingContext2D,
	{ cw, ch }: ReelRecording,
	ratio: number,
	baseline: number,
) {
	const mid_x = Math.round((cw * ratio) / 2) / ratio;
	const mid_y = Math.round((ch * ratio) / 2) / ratio;

	return (char: string, left: number, top: number) => {
		if (char === ' ') return;
		const mask = blocks.get(char);

		if (!mask) {
			ctx.fillText(char, left, top + baseline);

			return;
		}

		if (mask & 1) ctx.fillRect(left, top, mid_x, mid_y);

		if (mask & 2) ctx.fillRect(left + mid_x, top, cw - mid_x, mid_y);

		if (mask & 4) ctx.fillRect(left, top + mid_y, mid_x, ch - mid_y);

		if (mask & 8)
			ctx.fillRect(left + mid_x, top + mid_y, cw - mid_x, ch - mid_y);
	};
}

export function renderer(
	ctx: CanvasRenderingContext2D,
	recording: ReelRecording,
	theme: ReelPalette,
	original: ReelPalette,
	logo?: HTMLImageElement,
) {
	const { width, height, cols, rows, cw, ch } = recording;
	const x = (width - cols * cw) / 2;
	const y = (height - rows * ch) / 2;
	const size = cw / 0.6;
	const baseline = Math.round(ch / 2 + size * 0.36);
	const { background, accent } = theme;
	const paint = painter(original, theme);
	const fact_ink = reel_fact_colors(recording, theme);

	const styles = recording.styles.map(([fg, bg, attr]) => ({
		fg: paint(fg),
		bg: paint(bg),
		attr,
		font: `${attr & 4 ? 'italic ' : ''}${attr & 1 ? 800 : 400} ${size}px ReelMono, monospace`,
	}));

	const ratio = Math.max(1, Math.ceil(devicePixelRatio));
	ctx.canvas.width = width * ratio;
	ctx.canvas.height = height * ratio;
	ctx.scale(ratio, ratio);
	const draw_char = cell_painter(ctx, recording, ratio, baseline);

	function draw_row(row: ReelRow, index: number) {
		let left = x;
		const top = y + index * ch;

		for (const span of row) {
			const [key, text, cells] = span;
			const { fg, bg, attr, font } = styles[key];
			ctx.fillStyle = bg;
			ctx.fillRect(left, top, cells * cw, ch);
			ctx.fillStyle = fact_ink.get(span) ?? fg;
			ctx.font = font;

			if (text.trim()) {
				for (const { char, offset } of glyphs(text, cells))
					draw_char(char, left + offset * cw, top);
			}

			if (attr & 8)
				ctx.fillRect(left, top + baseline + 1, cells * cw, 1);
			left += cells * cw;
		}
	}

	return (picture: ReelPicture) => {
		ctx.fillStyle = background;
		ctx.fillRect(0, 0, width, height);
		const splash = logo && picture.splash;
		picture.rows.forEach((row, i) => {
			if (!splash?.sign.some((line) => line.index === i))
				draw_row(row, i);
		});

		if (logo && splash) {
			const { left, top, side } = splash;
			ctx.drawImage(logo, left, top, side, side);
		}

		// OpenTUI counts cursor positions from one, mouse cells from zero.
		if (picture.cursor) {
			const [cx, cy, color] = picture.cursor;
			ctx.fillStyle = paint(color);
			ctx.globalAlpha = 0.81;
			ctx.fillRect(x + (cx - 1) * cw, y + (cy - 1) * ch, cw, ch);
			ctx.globalAlpha = 1;
		}

		if (picture.mouse) {
			const [px, py, click] = picture.mouse;
			draw_pointer(ctx, x + px * cw, y + py * ch, accent, click);
		}
	};
}
