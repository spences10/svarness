import type { AnsiSpan, LogBody } from './ansi-spans.ts';
import { clip_segments } from './code-lines.ts';
import {
	code_label,
	highlight,
	language_of,
	token_style,
	type Segment,
} from './highlight.ts';
import type { TextWidth } from './markdown/text.ts';
import type { CodeColors, ThemeColors } from './theme/palettes.ts';

type Source = { wrap?: boolean } & (
	| { code: string; info?: unknown; streaming?: boolean }
	| {
			segments: readonly Segment[];
			gutter?: string;
			gutter_color?: string;
			width?: number;
	  }
);

type Output = { theme: ThemeColors; wrap?: boolean; fg?: string } & (
	| { body: LogBody; empty?: string }
	| { spans: readonly AnsiSpan[] }
);

export type ThemedText = (Source & { theme: CodeColors }) | Output;

export function styled_text(props: ThemedText, measure: TextWidth) {
	if ('spans' in props)
		return { fg: props.fg ?? props.theme.text, spans: props.spans };

	if ('body' in props) {
		const { body, empty = '', fg, theme } = props;

		return {
			fg: fg ?? theme.text,
			spans: body.spans.length
				? body.spans
				: [{ text: body.text || empty }],
		};
	}

	const { theme } = props;
	const spans: AnsiSpan[] = [];
	let label: string | undefined;
	let segments: readonly Segment[];

	if ('code' in props) {
		label = code_label(props.info);
		segments = highlight(
			props.code.replace(/\n$/, ''),
			language_of(label),
			props.streaming,
		);
	} else {
		const { gutter, gutter_color, width, wrap } = props;
		segments = props.segments;

		if (gutter !== undefined)
			spans.push({
				text: gutter,
				style: { fg: gutter_color ?? theme.muted },
			});

		if (!wrap && width !== undefined) {
			const room = width - measure(gutter ?? '');
			segments = clip_segments(segments, Math.max(4, room), measure);
		}
	}

	for (const { text, token } of segments)
		spans.push({ text, style: token_style(token, theme) });

	return { label, fg: theme.text, spans };
}
