// Terminals at least this wide pin widgets in a column on the right; narrower
// ones show a compact strip above the composer, so neither covers the reply.
export const pin_column_min_width = 110;

export const widget_widths = [42, 60, 72, 90] as const;

// Keep the chat space available at the breakpoint with the smallest pin.
// Every extra column can go to the pin until it reaches the preferred width.
export function pin_column_width(width: number, preferred: number) {
	if (pin_layout(width) === 'strip') return 0;

	return Math.min(
		preferred,
		widget_widths[0] + width - pin_column_min_width,
	);
}

// Widget border, padding and scrollbar, or trace borders and padding.
export const pin_column_text_width = (width: number) => width - 4;

// Strip rows shown before the rest fold into one "+N more" row.
export const pin_strip_rows = 3;

export const pin_layout = (width: number) =>
	width >= pin_column_min_width ? 'column' : 'strip';

// A widget value's first non-empty line, for one-line display.
export function first_line(text: string) {
	return (
		text
			.split('\n')
			.map((line) => line.trim())
			.find(Boolean) ?? ''
	);
}

// The id of the newest live widget still in its reply (0 when there is none).
export const newest_in_reply = (
	widgets: readonly { id: number; pinned: boolean }[],
) => widgets.findLast((w) => !w.pinned)?.id ?? 0;
