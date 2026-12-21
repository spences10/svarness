import { MarkdownDocument } from '@svarness/markdown';
import { closing_fence, opening_fence } from './composer-lines.ts';
import { line_noun } from './format.ts';

export const more_lines_text = (count: number) =>
	`${count} more ${line_noun(count)}`;

export const more_lines_hint = ' · click or ^T';

// These are source in a prompt, not components, imports or hidden metadata.
const literal = new Set([
	'directive_inline',
	'directive_leaf',
	'directive_container',
	'html',
	'html_comment',
	'svelte_tag',
	'svelte_block',
	'frontmatter',
	'import_statement',
	'definition',
	'footnote_definition',
]);

export const user_markdown = (source: string) =>
	MarkdownDocument.parse(source, literal).root;

// Fold before parsing so a closed paste only builds Markdown for visible lines.
export function cap_message(text: string, max: number) {
	const source = text.replace(/\r\n/g, '\n').replace(/\r/g, '␍');
	const full = { head: source, rest: '', hidden: 0 };

	if (max === Infinity) return full;
	const lines = source.split('\n');

	if (lines.length <= max) return full;
	let total = 0;
	let cut = -1;
	let close = '';
	let reopen = '';

	for (let i = 0; i < lines.length; i++) {
		if (total === max && cut < 0) cut = i;
		const open = opening_fence(lines[i]);

		if (!open) {
			total++;
			continue;
		}

		// Delimiters don't count. Both halves of a split fence keep its language.
		const start = i;

		for (i++; i < lines.length; i++)
			if (closing_fence(lines[i], open.marker)) break;

		const count = Math.max(1, i - start - 1);

		if (total < max && total + count > max) {
			cut = start + 1 + max - total;
			close = '\n' + open.marker;
			reopen = lines[start] + '\n';
		}

		total += count;
	}

	if (total <= max) return full;

	return {
		head: lines.slice(0, cut).join('\n') + close,
		rest: reopen + lines.slice(cut).join('\n'),
		hidden: total - max,
	};
}
