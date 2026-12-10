// Terminals at least this wide pin widgets in a column on the right; narrower
// ones show a compact strip above the composer, so neither covers the reply.
export const pin_column_min_width = 110;
export const pin_column_width = 42;

// Columns for text inside a pinned widget: the column less its border, padding and scrollbar.
export const pin_column_text_width = pin_column_width - 4;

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
