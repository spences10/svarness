import { diff } from 'node:util';
import type { Theme } from './theme';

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
