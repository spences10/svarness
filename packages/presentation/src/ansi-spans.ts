import ansi_regex from 'ansi-regex';
import type { ThemeColors } from './theme.ts';

type AnsiStyle = {
	fg?: string;
	bg?: string;
	bold?: boolean;
	italic?: boolean;
	strike?: boolean;
};

export type CheckSpan = { text: string; style?: AnsiStyle };

function hex_rgb(r: number, g: number, b: number) {
	const channels = [r, g, b];

	if (!channels.every((n) => n >= 0 && n <= 255)) return;

	return (
		'#' +
		channels.map((n) => n.toString(16).padStart(2, '0')).join('')
	);
}

function ansi_palette(theme: ThemeColors) {
	return [
		'#000000',
		theme.danger,
		theme.success,
		theme.warning,
		theme.accent,
		'#ff00ff',
		'#00bbbb',
		'#eeeeee',
		theme.muted,
		'#ff5555',
		'#55ff55',
		'#ffff55',
		'#5555ff',
		'#ff55ff',
		'#55ffff',
		'#ffffff',
	];
}

// xterm indices 16–231 form a 6×6×6 cube, followed by 24 greys.
const cube_levels = [0, 95, 135, 175, 215, 255];

function indexed_color(index: number, palette: string[]) {
	if (index < 16) return palette[index];

	if (index > 255) return;

	if (index >= 232) {
		const grey = 8 + (index - 232) * 10;

		return hex_rgb(grey, grey, grey);
	}

	const cube = index - 16;

	return hex_rgb(
		cube_levels[Math.floor(cube / 36)],
		cube_levels[Math.floor(cube / 6) % 6],
		cube_levels[cube % 6],
	);
}

type SgrState = AnsiStyle & { dim?: boolean };

// Apply SGR parameters in order: resets can share a sequence with new styles.
function apply_sgr(
	state: SgrState,
	params: string,
	palette: string[],
) {
	const codes = params.split(';').map(Number);

	for (let i = 0; i < codes.length; i++) {
		const code = codes[i];

		if (code === 0) state = {};
		else if (code === 1) state.bold = true;
		else if (code === 2) state.dim = true;
		else if (code === 3) state.italic = true;
		else if (code === 9) state.strike = true;
		else if (code === 22) {
			state.bold = false;
			state.dim = false;
		} else if (code === 23) state.italic = false;
		else if (code === 29) state.strike = false;
		else if (code === 39) state.fg = undefined;
		else if (code === 49) state.bg = undefined;
		else if (code >= 30 && code <= 37) state.fg = palette[code - 30];
		else if (code >= 40 && code <= 47) state.bg = palette[code - 40];
		else if (code >= 90 && code <= 97)
			state.fg = palette[8 + code - 90];
		else if (code >= 100 && code <= 107)
			state.bg = palette[8 + code - 100];
		else if (code === 38 || code === 48 || code === 58) {
			const mode = codes[++i];
			let color: string | undefined;

			if (mode === 5) color = indexed_color(codes[++i], palette);
			else if (mode === 2) {
				color = hex_rgb(codes[i + 1], codes[i + 2], codes[i + 3]);
				i += 3;
			}

			// Consume underline colours (58) without applying them to the text.
			if (color && code !== 58)
				state[code === 38 ? 'fg' : 'bg'] = color;
		}
	}

	return state;
}

export function ansi_spans(output: string, theme: ThemeColors) {
	const spans: CheckSpan[] = [];
	const palette = ansi_palette(theme);
	let state: SgrState = {};
	let start = 0;

	function emit(end: number) {
		if (end <= start) return;
		const text = output.slice(start, end);
		const { dim, ...style } = state;

		if (dim) style.fg ??= theme.muted;

		if (Object.values(style).some(Boolean))
			spans.push({ text, style });
		else spans.push({ text });
	}

	for (const match of output.matchAll(ansi_regex())) {
		emit(match.index);
		start = match.index + match[0].length;

		// Ignore cursor movement, terminal links and other non-styling controls.
		const control = match[0].replace(/^\u009b/, '\x1b[');

		if (!control.startsWith('\x1b[') || !control.endsWith('m'))
			continue;
		const params = control.slice(2, -1);

		if (/^[\d;]*$/.test(params))
			state = apply_sgr(state, params, palette);
	}

	emit(output.length);

	return spans;
}
