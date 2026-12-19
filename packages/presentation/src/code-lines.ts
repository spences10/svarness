import { highlight, language_of, type Segment } from './highlight.ts';

export type DiffKind = 'add' | 'del' | 'hunk' | 'note' | 'ctx';

export type DiffRow = {
	kind: DiffKind;
	marker: string;
	segments: Segment[];
};

export function path_language(path: string): string | undefined {
	const name = path.slice(path.lastIndexOf('/') + 1);
	const dot = name.lastIndexOf('.');

	return dot < 1 ? undefined : language_of(name.slice(dot + 1));
}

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

const graphemes = new Intl.Segmenter();

export function clip_text(
	text: string,
	width: number,
	measure: (text: string) => number,
) {
	if (width < 1) return '';

	return clip_segments([{ text }], width, measure)
		.map((part) => part.text)
		.join('');
}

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

		for (const { segment: ch } of graphemes.segment(text)) {
			const cells = measure(ch);

			if (used + cells > width - 1) break;
			kept += ch;
			used += cells;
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

export function diff_rows(
	lines: readonly string[],
	language: string | undefined,
): DiffRow[] {
	const kinds = lines.map(kind_of);

	const coded = lines.map((_, i) =>
		['add', 'del', 'ctx'].includes(kinds[i]),
	);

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
