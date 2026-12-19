import { ansi_spans, log_body, log_tail } from './ansi-spans.ts';
import { clip_segments } from './code-lines.ts';
import type { TextWidth } from './markdown/text.ts';
import type { ThemeColors } from './theme/palettes.ts';

export function check_heading(exit_code: number | null) {
	const label = exit_code === 0 ? 'Check passed' : 'Check failed';

	const exit =
		exit_code === null ? 'no exit code' : `exit ${exit_code}`;

	return `${label} · ${exit}`;
}

export function check_log(output: string, theme: ThemeColors) {
	const spans = ansi_spans(output, theme);
	const full = log_body(spans);

	function preview(width: number, measure: TextWidth) {
		return log_tail(
			spans,
			-3,
			(line) => clip_segments(line, width, measure),
			full.text.trimEnd().length,
		);
	}

	return { full, preview };
}
