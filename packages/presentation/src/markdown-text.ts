import {
	inline_role,
	plain_text,
	type MarkdownChild,
	type MarkdownNode,
} from '@svarness/markdown';

// Where a link goes in the app: its own URL for a web link, a file URL or file
// view for a workspace path, an empty string for nowhere.
export type LinkResolver = (href: string, kind?: 'path') => string;

export function nodes_of(parent: MarkdownNode, kind: string) {
	return parent.children.filter(
		(c): c is MarkdownNode =>
			typeof c !== 'string' && c.kind === kind,
	);
}

// How many cells a string occupies.
export type TextWidth = (text: string) => number;

// Where a link node points, as written; empty for none.
export function href_of(node: MarkdownNode): string {
	const href = node.attrs.href;

	return typeof href === 'string' ? href : '';
}

const scheme = /^[a-z][a-z0-9+.-]*:/i;

// Whether a link starts with a scheme (https:, mailto:, file:), so it is not a path.
export const has_scheme = (href: string) => scheme.test(href);

// Markdown targets are URLs. Read rows already have the literal filename.
export function linked_path(href: string, kind?: 'path') {
	if (kind === 'path') return href;

	if (has_scheme(href) || href.startsWith('//')) return '';
	const path = href.replace(/[?#].*$/, '');

	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

// A link shows its text, then the target in muted text, unless they match or
// the link is a file the text already names.
export function link_target(
	node: MarkdownNode,
	resolve: LinkResolver,
): string {
	const href = href_of(node);

	if (!href) return '';

	const file = href.startsWith('file:') || !has_scheme(href);

	if (file && resolve(href)) return '';

	const text = plain_text(node).trim();

	return text === href || 'mailto:' + text === href ? '' : href;
}

// What an inline child shows, one line, for measuring table columns.
export function shown_text(
	child: MarkdownChild,
	parent: MarkdownNode | undefined,
	resolve: LinkResolver,
): string {
	if (typeof child === 'string') return child;

	const inner = () =>
		child.children.map((c) => shown_text(c, child, resolve)).join('');

	switch (inline_role(child, parent)) {
		case 'break':
		case 'soft_break':
			return ' ';
		case 'image':
			return `[image: ${plain_text(child)}]`;
		case 'link': {
			const href = link_target(child, resolve);

			return inner() + (href ? ` (${href})` : '');
		}

		case 'directive':
		case 'literal':
		case 'code':
			return plain_text(child);
		default:
			if (child.kind === 'html_comment') return '';

			if (child.kind === 'footnote_reference')
				return `[^${String(child.attrs.label)}]`;

			return inner();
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
