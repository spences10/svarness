import { plain_text, type MarkdownNode } from '@svarness/markdown';

export type LinkResolver = (href: string, kind?: 'path') => string;

export function nodes_of(parent: MarkdownNode, kind: string) {
	return parent.children.filter(
		(c): c is MarkdownNode =>
			typeof c !== 'string' && c.kind === kind,
	);
}

export type TextWidth = (text: string) => number;

export function href_of(node: MarkdownNode): string {
	const href = node.attrs.href;

	return typeof href === 'string' ? href : '';
}

// Match whole file references, not the host and port inside a URL.
const location =
	/(?<=^|[\s(["'`])([\p{L}\p{N}_@~./+-]+):([1-9]\d*)(?::\d+)?(?=$|[\s)\]"'`,.:;!?])/gu;

export function* file_references(text: string) {
	if (!text.includes(':')) return;

	for (const match of text.matchAll(location)) {
		const [label, path, line] = match;

		if (!path.includes('/') && !/\.\p{L}/u.test(path)) continue;
		yield { label, path, line, index: match.index };
	}
}

const scheme = /^[a-z][a-z0-9+.-]*:/i;

export const has_scheme = (href: string) => scheme.test(href);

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

export function link_target(
	node: MarkdownNode,
	resolve: LinkResolver,
): string {
	const href = href_of(node);

	if (!href) return '';

	if (resolve(href).startsWith('file:')) return '';

	const text = plain_text(node).trim();

	return text === href || 'mailto:' + text === href ? '' : href;
}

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
