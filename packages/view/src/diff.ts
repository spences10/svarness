import type { Theme } from './theme.ts';

// A line diff: [kind, line] with 0 same, 1 removed, -1 added (removals
// first within a change). Common prefix and suffix are trimmed, then an LCS
// table aligns the middle; past max_cells cells the middle is shown as one
// replacement instead, which keeps huge rewrites cheap.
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
		// lcs[i][j]: common lines between x[i..] and y[j..].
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

// Compare complete lines, so changing only the final newline is still visible.
export function preview(before: string, after: string): string {
	if (before === after) return '(no changes)';
	const lines = (s: string) => s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
	const changes = diff(lines(before), lines(after));
	const output: string[] = [];

	let old_line = 1,
		new_line = 1,
		in_hunk = false;

	for (let i = 0; i < changes.length; i++) {
		const [kind, line] = changes[i];

		const visible =
			kind !== 0 ||
			changes.slice(Math.max(0, i - 2), i + 3).some(([k]) => k !== 0);

		if (visible) {
			if (!in_hunk) output.push(`@@ -${old_line} +${new_line} @@`);
			const marks: Record<number, string> = { 1: '- ', [-1]: '+ ' };

			output.push(
				(marks[kind] ?? '  ') +
					line.replace(/\n$/, '').replace(/\r/g, '␍'),
			);

			if (!line.endsWith('\n'))
				output.push('\\ No newline at end of file');
		}

		in_hunk = visible;

		if (kind !== -1) old_line++;

		if (kind !== 1) new_line++;
	}

	return output.join('\n');
}

export function diff_lines(before: string, after: string): string[] {
	return preview(before, after).split('\n');
}

export function line_color(
	line: string,
	theme: Pick<
		Theme,
		'success' | 'danger' | 'accent' | 'warning' | 'text'
	>,
) {
	if (line.startsWith('+ ')) return theme.success;

	if (line.startsWith('- ')) return theme.danger;

	if (line.startsWith('@@')) return theme.accent;

	if (line.startsWith('\\')) return theme.warning;

	return theme.text;
}
