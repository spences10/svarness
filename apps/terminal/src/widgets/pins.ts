// Terminals at least this wide pin widgets in a column on the right; narrower
// ones show a compact strip above the composer, so neither covers the reply.
export const pin_column_min_width = 110;
export const pin_column_width = 42;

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
