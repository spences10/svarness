// A branch's `git diff`, in the two-column form the review diffs use:
// "+ ", "- " and "  " before the code, "@@" for a hunk, "\" for a note.

export type BranchFileDiff = {
	path: string;
	/** `new file` or `deleted`; empty for an edit. */
	note: string;
	lines: string[];
};

/** The files of a `git diff`, with each line in the review's form. */
export function branch_diff_files(text: string): BranchFileDiff[] {
	const files: BranchFileDiff[] = [];
	let file: BranchFileDiff | undefined;
	let in_hunk = false;

	for (const line of text.replace(/\n$/, '').split('\n')) {
		if (line.startsWith('diff --git ')) {
			const at = line.lastIndexOf(' b/');

			file = {
				path: at < 0 ? line.slice(11) : line.slice(at + 3),
				note: '',
				lines: [],
			};
			files.push(file);
			in_hunk = false;
		} else if (!file) continue;
		else if (line.startsWith('@@')) {
			in_hunk = true;
			file.lines.push(line);
		} else if (in_hunk) {
			if (line.startsWith('+')) file.lines.push(`+ ${line.slice(1)}`);
			else if (line.startsWith('-'))
				file.lines.push(`- ${line.slice(1)}`);
			else if (line.startsWith('\\')) file.lines.push(line);
			else file.lines.push(`  ${line.slice(1)}`);
		} else if (line.startsWith('new file mode'))
			file.note = 'new file';
		else if (line.startsWith('deleted file mode'))
			file.note = 'deleted';
		else if (line.startsWith('Binary files'))
			file.lines.push('\\ Binary file differs');
	}

	return files;
}

/** All files in one list, each after a `@@ path` line. */
export const branch_diff_lines = (text: string): string[] =>
	branch_diff_files(text).flatMap(({ path, note, lines }) => [
		`@@ ${path}${note ? ` (${note})` : ''}`,
		...lines,
	]);
