// A line with no spaces after its two-character diff prefix cannot wrap; cut it with an ellipsis.
export function clip_unbroken(
	line: string,
	width: number,
	measure: (text: string) => number = (text) => text.length,
): string {
	if (measure(line) <= width || /\s/.test(line.slice(2))) return line;

	let out = '';

	for (const ch of line) {
		if (measure(out + ch) > width - 1) break;
		out += ch;
	}

	return out + '…';
}
