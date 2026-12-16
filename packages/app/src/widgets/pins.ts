export const pin_column_min_width = 110;

export const widget_widths = [42, 60, 72, 90] as const;

export function pin_column_width(width: number, preferred: number) {
	if (pin_layout(width) === 'strip') return 0;

	return Math.min(
		preferred,
		widget_widths[0] + width - pin_column_min_width,
	);
}

export const pin_column_text_width = (width: number) => width - 4;

export const pin_strip_rows = 3;

export const pin_layout = (width: number) =>
	width >= pin_column_min_width ? 'column' : 'strip';

export function first_line(text: string) {
	return (
		text
			.split('\n')
			.map((line) => line.trim())
			.find(Boolean) ?? ''
	);
}

export const newest_in_reply = (
	widgets: readonly { id: number; pinned: boolean }[],
) => widgets.findLast((w) => !w.pinned)?.id ?? 0;
