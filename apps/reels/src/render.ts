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

// Fractional cell sizes are normal in fullscreen and at browser zoom.
// Round shared edges, not individual widths, to avoid seams in solid bars.
function cell_painter(
	ctx: CanvasRenderingContext2D,
	{ width, height, cw, ch }: ReelRecording,
	baseline: number,
) {
	const sx = ctx.canvas.width / width;
	const sy = ctx.canvas.height / height;
	ctx.setTransform(sx, 0, 0, sy, 0, 0);
	const snap_x = (x: number) => Math.round(x * sx) / sx;
	const snap_y = (y: number) => Math.round(y * sy) / sy;

	function fill(x: number, y: number, w: number, h: number) {
		const left = snap_x(x);
		const top = snap_y(y);
		ctx.fillRect(
			left,
			top,
			snap_x(x + w) - left,
			snap_y(y + h) - top,
		);
	}

	function draw_char(char: string, left: number, top: number) {
		if (char === ' ') return;
		const mask = blocks.get(char);

		if (!mask) {
			ctx.fillText(char, snap_x(left), snap_y(top + baseline));

			return;
		}

		if (mask & 1) fill(left, top, cw / 2, ch / 2);

		if (mask & 2) fill(left + cw / 2, top, cw / 2, ch / 2);

		if (mask & 4) fill(left, top + ch / 2, cw / 2, ch / 2);

		if (mask & 8) fill(left + cw / 2, top + ch / 2, cw / 2, ch / 2);
	}

	return { draw_char, fill };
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

	const { draw_char, fill } = cell_painter(ctx, recording, baseline);

	function draw_row(row: ReelRow, index: number) {
		let left = x;
		const top = y + index * ch;

		for (const span of row) {
			const [key, text, cells] = span;
			const { fg, bg, attr, font } = styles[key];
			ctx.fillStyle = bg;
			fill(left, top, cells * cw, ch);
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
			fill(x + (cx - 1) * cw, y + (cy - 1) * ch, cw, ch);
			ctx.globalAlpha = 1;
		}

		if (picture.mouse) {
			const [px, py, click] = picture.mouse;
			draw_pointer(ctx, x + px * cw, y + py * ch, accent, click);
		}
	};
}
