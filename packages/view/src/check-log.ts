import ansi_regex from 'ansi-regex';
import {
	createColorPalette,
	defaultNamedColorsMap,
	parseAnsiSequences,
} from 'ansi-sequence-parser';
import { clip_segments } from './code-lines.ts';
import type { TextWidth } from './markdown-text.ts';
import type { ThemeColors } from './theme.ts';

// Only pass styling to the colour parser, not cursor movement or terminal links.
function keep_style(control: string) {
	const sequence = control.replace(/^\u009b/, '\x1b[');

	if (!sequence.startsWith('\x1b[') || !sequence.endsWith('m'))
		return '';

	return sequence === '\x1b[m' ? '\x1b[0m' : sequence;
}

function styled_output(clean: string, theme: ThemeColors) {
	const palette = createColorPalette({
		...defaultNamedColorsMap,
		red: theme.danger,
		green: theme.success,
		yellow: theme.warning,
		blue: theme.accent,
		brightBlack: theme.muted,
	});

	return parseAnsiSequences(clean).map(
		({ value, foreground, background, decorations }) => {
			const dim = decorations.has('dim') ? theme.muted : undefined;

			return {
				text: value,
				style: {
					fg: foreground ? palette.value(foreground) : dim,
					bg: background ? palette.value(background) : undefined,
					bold: decorations.has('bold'),
					italic: decorations.has('italic'),
					strike: decorations.has('strikethrough'),
				},
			};
		},
	);
}

type CheckSpan = {
	text: string;
	style?: ReturnType<typeof styled_output>[number]['style'];
};

function log_body(spans: CheckSpan[]) {
	const text = spans.map((span) => span.text).join('');

	return {
		text,
		spans: spans.some((span) => span.style) ? spans : [],
	};
}

export function check_log(output: string, theme: ThemeColors) {
	const clean = output.replace(ansi_regex(), keep_style);

	const spans: CheckSpan[] = clean.includes('\x1b[')
		? styled_output(clean, theme)
		: [{ text: clean }];

	const full = log_body(spans);

	// Split after parsing: a colour may start before the last three lines.
	function preview(width: number, measure: TextWidth) {
		let remaining = full.text.trimEnd().length;
		const lines: CheckSpan[][] = [[]];

		for (const { text, style } of spans) {
			if (!remaining) break;
			text
				.slice(0, remaining)
				.split('\n')
				.forEach((part, i) => {
					if (i) lines.push([]);

					if (part)
						lines[lines.length - 1].push({ text: part, style });
				});
			remaining -= Math.min(text.length, remaining);
		}

		const result: CheckSpan[] = [];
		lines.slice(-3).forEach((line, i) => {
			if (i) result.push({ text: '\n' });
			result.push(...clip_segments(line, width, measure));
		});

		return log_body(result);
	}

	return { full, preview };
}
