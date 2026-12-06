export type Bar = { label: string; value: number };

function chart_number(text: string) {
	const clean = text.trim().replaceAll(',', '');

	if (!clean) return undefined;
	const value = Number(clean);

	return Number.isFinite(value) ? value : undefined;
}

// A row is [label, value text]. Non-numeric rows are skipped and counted. While
// the body is still `open`, a last row with no value yet is being written, so
// it is not counted.
export function chart_bars(
	rows: readonly (readonly [string, string])[],
	open = false,
) {
	const bars: Bar[] = [];
	let skipped = 0;

	for (const [i, [label, text]] of rows.entries()) {
		if (open && i === rows.length - 1 && !text.trim()) continue;
		const value = chart_number(text);

		if (value === undefined || !label.trim()) skipped++;
		else bars.push({ label: label.trim(), value });
	}

	return { bars, skipped };
}

// `label: number` splits at the last colon, so labels may contain colons.
export function split_list_row(text: string): [string, string] {
	const at = text.lastIndexOf(':');

	return at < 0
		? [text, '']
		: [text.slice(0, at), text.slice(at + 1)];
}
