import { expect, test } from 'vite-plus/test';
import {
	branch_diff_files,
	branch_diff_lines,
} from './branch-diff.ts';

const text = `diff --git a/a.txt b/a.txt
index 1..2 100644
--- a/a.txt
+++ b/a.txt
@@ -1,3 +1,3 @@
 one
-two
+TWO
 three
diff --git a/dir/c.ts b/dir/c.ts
new file mode 100644
index 0..3
--- /dev/null
+++ b/dir/c.ts
@@ -0,0 +1,2 @@
+export const c = 1;
+
\\ No newline at end of file
diff --git a/img.png b/img.png
Binary files a/img.png and b/img.png differ
`;

test('files carry their path, a note, and lines in the review form', () => {
	const files = branch_diff_files(text);

	expect(files.map((f) => [f.path, f.note])).toEqual([
		['a.txt', ''],
		['dir/c.ts', 'new file'],
		['img.png', ''],
	]);
	expect(files[0].lines).toEqual([
		'@@ -1,3 +1,3 @@',
		'  one',
		'- two',
		'+ TWO',
		'  three',
	]);
	expect(files[1].lines).toEqual([
		'@@ -0,0 +1,2 @@',
		'+ export const c = 1;',
		'+ ',
		'\\ No newline at end of file',
	]);
	expect(files[2].lines).toEqual(['\\ Binary file differs']);
});

test('the flat list puts each file after a @@ line with its path', () => {
	const lines = branch_diff_lines(text);

	expect(lines[0]).toBe('@@ a.txt');
	expect(lines).toContain('@@ dir/c.ts (new file)');
	expect(branch_diff_lines('')).toEqual([]);
});
