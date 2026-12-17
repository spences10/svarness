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
