import { structuredPatch } from 'diff';

export type RecordedChange = {
	readonly path: string;
	readonly before: string | null;
	readonly after: string;
	readonly status: string;
	readonly error?: string;
	readonly omitted?: boolean;
};

export type DiffRow = {
	readonly kind:
		| 'hunk'
		| 'context'
		| 'addition'
		| 'deletion'
		| 'note';
	readonly text: string;
};

function line_number(value: number | undefined, width: number) {
	return value === undefined
		? ' '.repeat(width)
		: String(value).padStart(width);
}

/** Build a small, line-numbered unified diff with the maintained `diff` package. */
export function diff_rows(change: RecordedChange): DiffRow[] {
	if (change.omitted)
		return [
			{
				kind: 'note',
				text: 'Content omitted from history; no file contents are available.',
			},
		];

	const patch = structuredPatch(
		change.path,
		change.path,
		change.before ?? '',
		change.after,
		'',
		'',
		{ context: 3 },
	);
	const rows: DiffRow[] = [];

	for (const hunk of patch.hunks) {
		const oldEnd = hunk.oldStart + Math.max(hunk.oldLines - 1, 0);
		const newEnd = hunk.newStart + Math.max(hunk.newLines - 1, 0);
		const width = Math.max(
			String(oldEnd).length,
			String(newEnd).length,
			1,
		);
		rows.push({
			kind: 'hunk',
			text: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
		});

		let oldLine = hunk.oldStart;
		let newLine = hunk.newStart;
		for (const line of hunk.lines) {
			const marker = line[0] ?? ' ';
			const body = line.slice(1);
			if (marker === '-') {
				rows.push({
					kind: 'deletion',
					text: `${line_number(oldLine++, width)} ${line_number(undefined, width)} - ${body}`,
				});
			} else if (marker === '+') {
				rows.push({
					kind: 'addition',
					text: `${line_number(undefined, width)} ${line_number(newLine++, width)} + ${body}`,
				});
			} else {
				rows.push({
					kind: 'context',
					text: `${line_number(oldLine++, width)} ${line_number(newLine++, width)}   ${body}`,
				});
			}
		}
	}

	if (!rows.length)
		rows.push({ kind: 'note', text: 'No content changes recorded.' });
	return rows;
}

function clean_path(value: string) {
	const path = value.trim().replace(/^\"|\"$/g, '');
	if (path === '/dev/null') return path;
	return path.replace(/^[ab]\//, '');
}

export type FencedDiff = {
	readonly path: string;
	readonly lines: readonly string[];
};

/** Read multi-file unified diffs included in fenced diff or patch reply blocks. */
export function fenced_diffs(text: string): FencedDiff[] {
	const found: FencedDiff[] = [];
	const blocks = text.matchAll(
		/```(?:diff|patch)\s*\n([\s\S]*?)```/gi,
	);
	for (const block of blocks) {
		const lines = block[1].replace(/\r\n/g, '\n').split('\n');
		let current: { path: string; lines: string[] } | undefined;
		for (let i = 0; i < lines.length; i++) {
			if (lines[i].startsWith('--- ')) {
				const oldPath = clean_path(lines[i].slice(4).split('\t')[0]);
				const next = lines[i + 1];
				if (next?.startsWith('+++ ')) {
					const newPath = clean_path(next.slice(4).split('\t')[0]);
					if (current) found.push(current);
					current = {
						path: newPath === '/dev/null' ? oldPath : newPath,
						lines: [lines[i], next],
					};
					i++;
					continue;
				}
			}
			if (current) current.lines.push(lines[i]);
		}
		if (current) found.push(current);
	}
	return found;
}
