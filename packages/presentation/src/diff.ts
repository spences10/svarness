const max_cells = 4_000_000;

type Change = [0 | 1 | -1, string];

export function diff(
	a: readonly string[],
	b: readonly string[],
): Change[] {
	let start = 0;

	while (
		start < a.length &&
		start < b.length &&
		a[start] === b[start]
	)
		start++;

	let end_a = a.length,
		end_b = b.length;

	while (
		end_a > start &&
		end_b > start &&
		a[end_a - 1] === b[end_b - 1]
	) {
		end_a--;
		end_b--;
	}

	const out: Change[] = a.slice(0, start).map((line) => [0, line]);

	const x = a.slice(start, end_a),
		y = b.slice(start, end_b);

	if (x.length * y.length > max_cells) {
		for (const line of x) out.push([1, line]);

		for (const line of y) out.push([-1, line]);
	} else {
		const width = y.length + 1;
		const lcs = new Uint32Array((x.length + 1) * width);

		for (let i = x.length - 1; i >= 0; i--)
			for (let j = y.length - 1; j >= 0; j--)
				lcs[i * width + j] =
					x[i] === y[j]
						? lcs[(i + 1) * width + j + 1] + 1
						: Math.max(
								lcs[(i + 1) * width + j],
								lcs[i * width + j + 1],
							);

		let i = 0,
			j = 0;

		while (i < x.length || j < y.length) {
			if (i < x.length && j < y.length && x[i] === y[j]) {
				out.push([0, x[i++]]);
				j++;
			} else if (
				j >= y.length ||
				(i < x.length &&
					lcs[(i + 1) * width + j] >= lcs[i * width + j + 1])
			)
				out.push([1, x[i++]]);
			else out.push([-1, y[j++]]);
		}
	}

	for (const line of a.slice(end_a)) out.push([0, line]);

	return out;
}

const gutters = {
	add: { marker: '+ ', color: 'success' },
	del: { marker: '- ', color: 'danger' },
	ctx: { marker: '  ', color: 'text' },
	hunk: { marker: '', color: 'accent' },
	note: { marker: '', color: 'warning' },
	unchanged: { marker: '', color: 'text' },
} as const;

function diff_line(kind: keyof typeof gutters, text: string) {
	return { kind, text, ...gutters[kind] };
}

export type DiffLine = ReturnType<typeof diff_line>;

const kinds = { 1: 'del', [-1]: 'add', 0: 'ctx' } as const;

export function diff_lines(before: string, after: string) {
	if (before === after)
		return {
			lines: [diff_line('unchanged', '(no changes)')],
			added: 0,
			removed: 0,
		};

	const split = (s: string) => s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
	const changes = diff(split(before), split(after));
	const lines: DiffLine[] = [];

	let old_line = 1,
		new_line = 1,
		added = 0,
		removed = 0,
		in_hunk = false;

	for (let i = 0; i < changes.length; i++) {
		const [op, line] = changes[i];
		const kind = kinds[op];

		const visible =
			kind !== 'ctx' ||
			changes.slice(Math.max(0, i - 2), i + 3).some(([k]) => k !== 0);

		if (visible) {
			if (!in_hunk)
				lines.push(
					diff_line('hunk', `@@ -${old_line} +${new_line} @@`),
				);

			lines.push(
				diff_line(kind, line.replace(/\n$/, '').replace(/\r/g, '␍')),
			);

			if (!line.endsWith('\n'))
				lines.push(diff_line('note', '\\ No newline at end of file'));
		}

		in_hunk = visible;

		if (kind === 'add') added++;
		else old_line++;

		if (kind === 'del') removed++;
		else new_line++;
	}

	return { lines, added, removed };
}

export function preview(before: string, after: string): string {
	return diff_lines(before, after)
		.lines.map(({ marker, text }) => marker + text)
		.join('\n');
}
