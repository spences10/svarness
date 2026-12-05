import { diff } from 'node:util';

// The same line diff the terminal shows (see apps/terminal/src/preview.ts),
// computed here because the page cannot import node:util.
export function diff_lines(before: string, after: string): string[] {
	if (before === after) return ['(no changes)'];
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
			output.push(
				(kind === 1 ? '- ' : kind === -1 ? '+ ' : '  ') +
					line.replace(/\n$/, '').replace(/\r/g, '␍'),
			);
			if (!line.endsWith('\n'))
				output.push('\\ No newline at end of file');
		}
		in_hunk = visible;
		if (kind !== -1) old_line++;
		if (kind !== 1) new_line++;
	}
	return output;
}
