import {
	inline_role,
	plain_text,
	type MarkdownChild,
	type MarkdownNode,
} from '@svarness/markdown';

// Where a link goes in the app: its own URL for a web link, a file URL or file
// view for a workspace path, an empty string for nowhere.
export type LinkResolver = (href: string) => string;

// How many cells a string occupies.
export type TextWidth = (text: string) => number;

const scheme = /^[a-z][a-z0-9+.-]*:/i;

// Schemes belong to the renderer. Strip fragments and queries before
// decoding so escaped # and ? remain part of the filename.
export function transcript_links(
	url: LinkResolver,
	file: LinkResolver,
): LinkResolver {
	return (href) => {
		if (scheme.test(href)) return url(href);
		let [path] = href.split(/[?#]/, 1);

		try {
			path = decodeURIComponent(
				path.replace(/%(?![\da-f]{2})/gi, '%25'),
			);
		} catch {
			// Keep the literal path if the escapes are not UTF-8.
		}

		return !path || path.startsWith('//') ? '' : file(path);
	};
}

// Resolve once for both the click target and the muted text beside it.
export function link_target(
	node: MarkdownNode,
	resolve: LinkResolver,
) {
	const raw =
		typeof node.attrs.href === 'string' ? node.attrs.href : '';

	const href = resolve(raw);
	const file = raw.startsWith('file:') || !scheme.test(raw);

	if (!raw || (file && href)) return { href, suffix: '' };
	const text = plain_text(node).trim();
	const same = raw === text || raw === 'mailto:' + text;

	return { href, suffix: same ? '' : ` (${raw})` };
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
		case 'link':
			return inner() + link_target(child, resolve).suffix;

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
