import { ansi_spans, type CheckSpan } from './ansi-spans.ts';
import { clip_segments } from './code-lines.ts';
import type { TextWidth } from './markdown-text.ts';
import type { ThemeColors } from './theme.ts';

export function check_heading(exit_code: number | null) {
	const label = exit_code === 0 ? 'Check passed' : 'Check failed';

	const exit =
		exit_code === null ? 'no exit code' : `exit ${exit_code}`;

	return `${label} · ${exit}`;
}

function log_body(spans: CheckSpan[]) {
	const text = spans.map((span) => span.text).join('');

	return {
		text,
		spans: spans.some((span) => span.style) ? spans : [],
	};
}

export function check_log(output: string, theme: ThemeColors) {
	const spans = ansi_spans(output, theme);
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
