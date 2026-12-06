// Terminals at least this wide pin widgets in a column on the right; narrower
// ones show a compact strip above the composer, so neither covers the reply.
export const PIN_COLUMN_MIN_WIDTH = 110;
export const PIN_COLUMN_WIDTH = 42;

// Strip rows shown before the rest fold into one "+N more" row.
export const PIN_STRIP_ROWS = 3;

export const pin_layout = (width: number) =>
	width >= PIN_COLUMN_MIN_WIDTH ? 'column' : 'strip';

// A widget value's first non-empty line, for one-line display.
export function first_line(text: string) {
	return (
		text
			.split('\n')
			.map((line) => line.trim())
			.find(Boolean) ?? ''
	);
}
