// Fails unless the items a report lists as below their reorder level
// are exactly washers and gaskets. A report may also have sections for
// items at or above the level; those may name any item. Sections start
// at a markdown heading, a line that is only bold text, or a line that
// ends in a colon. A section is "below" when its heading says below,
// low or under, and not above, ok or enough. A report with no headings
// at all is read as one below section.
// Usage: bun below-level.js <report>
import { readFileSync } from 'node:fs';

const items = ['bolts', 'washers', 'nuts', 'gaskets', 'springs'];
const washers_and_gaskets = ['gaskets', 'washers'];

const is_heading = (line) =>
	/^#{1,6}\s/.test(line) ||
	/^\*\*[^*]+\*\*:?$/.test(line) ||
	(line.endsWith(':') && !/^([-*+]|\d+\.|\|)/.test(line));

const is_below_heading = (line) =>
	/\b(below|low|under)/i.test(line) &&
	!/\b(above|ok|enough|sufficient|healthy|fine)\b/i.test(line);

const lines = readFileSync(process.argv[2], 'utf8')
	.split('\n')
	.map((line) => line.trim());

const below_text = [];
let in_below = !lines.some(is_heading);

for (const line of lines)
	if (is_heading(line)) in_below = is_below_heading(line);
	else if (in_below) below_text.push(line);

const below_items = items
	.filter((item) =>
		new RegExp(`\\b${item}\\b`, 'i').test(below_text.join('\n')),
	)
	.sort();

if (below_items.join() !== washers_and_gaskets.join()) {
	console.error(
		`Below reorder level, the report lists: ${below_items.join(', ') || 'nothing'}. Expected: ${washers_and_gaskets.join(', ')}.`,
	);
	process.exit(1);
}
