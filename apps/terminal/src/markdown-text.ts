import {
	inline_role,
	plain_text,
	type MarkdownChild,
	type MarkdownNode,
} from '@svarness/markdown';

// The terminal shows a link as its text, then the target in muted text, unless they match.
export function link_target(node: MarkdownNode): string {
	const href = node.attrs.href;

	if (typeof href !== 'string' || !href) return '';
	const text = plain_text(node).trim();

	return text === href || 'mailto:' + text === href ? '' : href;
}

// What an inline child shows, one line, for measuring table columns.
export function shown_text(
	child: MarkdownChild,
	parent?: MarkdownNode,
): string {
	if (typeof child === 'string') return child;

	switch (inline_role(child, parent)) {
		case 'break':
		case 'soft_break':
			return ' ';
		case 'image':
			return `[image: ${plain_text(child)}]`;
		case 'link': {
			const href = link_target(child);

			return (
				child.children.map((c) => shown_text(c, child)).join('') +
				(href ? ` (${href})` : '')
			);
		}

		case 'literal':
		case 'code':
			return plain_text(child);
		default:
			if (child.kind === 'html_comment') return '';

			if (child.kind === 'footnote_reference')
				return `[^${String(child.attrs.label)}]`;

			return child.children.map((c) => shown_text(c, child)).join('');
	}
}

// Shrink table columns, widest first, until the table (borders and padding included) fits.
export function fit_widths(
	widths: number[],
	available: number,
	min = 3,
): number[] {
	const out = [...widths];
	const budget = available - 3 * out.length - 1;
	let total = out.reduce((a, b) => a + b, 0);

	while (total > budget) {
		let widest = 0;

		for (let c = 1; c < out.length; c++)
			if (out[c] > out[widest]) widest = c;

		if (out[widest] <= min) break;
		out[widest]--;
		total--;
	}

	return out;
}
