// Fails unless the file lists exactly the given items, one per line, in
// any order, without repeats. Blank lines, a leading `./` and a leading
// `- ` are ignored.
// Usage: node lines-equal.js <file> [item...]
import { readFileSync } from 'node:fs';

const [file, ...expected] = process.argv.slice(2);

const lines = readFileSync(file, 'utf8')
	.split('\n')
	.map((line) => line.trim().replace(/^- /, '').replace(/^\.\//, ''))
	.filter(Boolean)
	.sort();

if (lines.join('\n') !== [...expected].sort().join('\n')) {
	console.error(
		`${file} lists [${lines.join(', ')}], expected [${expected.join(', ')}]`,
	);
	process.exit(1);
}
