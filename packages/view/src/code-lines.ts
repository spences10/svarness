import { highlight, language_of, type Segment } from './highlight.ts';

export type DiffKind = 'add' | 'del' | 'hunk' | 'note' | 'ctx';

// A diff line split into its two-column marker and the code after it.
export type DiffRow = {
	kind: DiffKind;
	marker: string;
	segments: Segment[];
};

// The highlight language of a file path, by extension (greet.ts gives typescript).
export function path_language(path: string): string | undefined {
	const name = path.slice(path.lastIndexOf('/') + 1);
	const dot = name.lastIndexOf('.');

	return dot < 1 ? undefined : language_of(name.slice(dot + 1));
}

// Highlight a whole text, then cut the segments at newlines so each line keeps its colours.
export function code_lines(
	text: string,
	language: string | undefined,
): Segment[][] {
	const lines: Segment[][] = [[]];

	for (const { text: chunk, token } of highlight(text, language)) {
		chunk.split('\n').forEach((part, i) => {
			if (i > 0) lines.push([]);

			if (part) lines[lines.length - 1].push({ text: part, token });
		});
	}

	return lines;
}

// Cut segments to `width` columns, ending in an ellipsis; leading spaces stay.
export function clip_segments<T extends Segment>(
	segments: readonly T[],
	width: number,
	measure: (text: string) => number = (text) => text.length,
): (T | Segment)[] {
	if (segments.reduce((sum, s) => sum + measure(s.text), 0) <= width)
		return [...segments];

	const out: (T | Segment)[] = [];
	let used = 0;

	for (const segment of segments) {
		const { text } = segment;
		let kept = '';

		for (const ch of text) {
			if (used + measure(ch) > width - 1) break;
			kept += ch;
			used += measure(ch);
		}

		if (kept) out.push({ ...segment, text: kept });

		if (kept !== text) break;
	}

	out.push({ text: '…' });

	return out;
}

const kind_of = (line: string): DiffKind => {
	if (line.startsWith('+ ')) return 'add';

	if (line.startsWith('- ')) return 'del';

	if (line.startsWith('@@')) return 'hunk';

	return line.startsWith('\\') ? 'note' : 'ctx';
};

// Diff lines with the code after each "+ ", "- " or "  " marker highlighted for `language`.
export function diff_rows(
	lines: readonly string[],
	language: string | undefined,
): DiffRow[] {
	const kinds = lines.map(kind_of);

	const coded = lines.map((_, i) =>
		['add', 'del', 'ctx'].includes(kinds[i]),
	);

	// One pass over all code lines, so multi-line comments and strings colour together.
	const marked = code_lines(
		lines
			.flatMap((l, i) => (coded[i] ? [l.slice(2)] : []))
			.join('\n'),
		language,
	);

	let next = 0;

	return lines.map((line, i) => {
		if (!coded[i])
			return {
				kind: kinds[i],
				marker: '',
				segments: [{ text: line }],
			};

		return {
			kind: kinds[i],
			marker: line.slice(0, 2),
			segments: marked[next++] ?? [],
		};
	});
}
