// Fails unless the report's `## Below reorder level` section lists
// exactly washers and gaskets, one `- <item>` line each. The prompt asks
// for that section; the rest of the report is free text and not read.
// Usage: bun below-level.js <report>
import { readFileSync } from 'node:fs';

const expected = ['gaskets', 'washers'];
const lines = readFileSync(process.argv[2], 'utf8').split('\n');

const start = lines.findIndex((line) =>
	/^##\s+below reorder level\s*$/i.test(line.trim()),
);

if (start < 0) {
	console.error('No `## Below reorder level` heading.');
	process.exit(1);
}

const section = [];

for (const line of lines.slice(start + 1)) {
	if (/^#{1,6}\s/.test(line.trim())) break;
	section.push(line.trim());
}

// The item is the first word of each list line, without markup.
const listed = section
	.filter((line) => /^[-*+]\s+/.test(line))
	.map((line) =>
		line
			.replace(/^[-*+]\s+/, '')
			.replace(/[*_`]/g, '')
			.split(/[\s:,(]/)[0]
			.toLowerCase(),
	)
	.sort();

if (listed.join() !== expected.join()) {
	console.error(
		`Below reorder level, the report lists: ${listed.join(', ') || 'nothing'}. Expected: ${expected.join(', ')}.`,
	);
	process.exit(1);
}
