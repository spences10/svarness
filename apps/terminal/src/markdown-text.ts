import {
	inline_role,
	plain_text,
	type MarkdownChild,
	type MarkdownNode,
} from '@svarness/markdown';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const scheme = /^[a-z][a-z0-9+.-]*:/i;

// Where relative links in replies resolve from; set once at start.
let link_root = '';

export function set_link_root(root: string) {
	link_root = root;
}

export function is_file_href(href: string): boolean {
	return href.startsWith('file:');
}

// The URL a link opens: a relative or workspace path becomes an absolute file:// URL.
export function link_href(node: MarkdownNode): string {
	const href = node.attrs.href;

	if (typeof href !== 'string' || !href) return '';

	if (scheme.test(href)) return href;

	if (!link_root || href.startsWith('#') || href.startsWith('//'))
		return '';

	const path = href.replace(/[?#].*$/, '');

	if (!path) return '';

	let decoded = path;

	try {
		decoded = decodeURIComponent(path);
	} catch {
		/* keep the raw path */
	}

	return pathToFileURL(resolve(link_root, decoded)).href;
}

// The terminal shows a link as its text, then the target in muted text, unless they
// match or the link is a file the text already names.
export function link_target(node: MarkdownNode): string {
	const href = node.attrs.href;

	if (typeof href !== 'string' || !href) return '';

	if (is_file_href(link_href(node))) return '';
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

// Break text into lines of at most `width` columns: at spaces, and inside words too long for a line.
export function wrap_text(text: string, width: number): string[] {
	const lines: string[] = [];
	let line = '';

	for (const word of text.split(/\s+/).filter(Boolean)) {
		let rest = word;

		while (Bun.stringWidth(rest) > width) {
			let head = '';

			for (const ch of rest) {
				if (Bun.stringWidth(head + ch) > width) break;
				head += ch;
			}

			if (!head) head = Array.from(rest)[0];

			if (line) lines.push(line);
			line = '';
			lines.push(head);
			rest = rest.slice(head.length);
		}

		if (!rest) continue;

		if (!line) line = rest;
		else if (Bun.stringWidth(line + ' ' + rest) <= width)
			line += ' ' + rest;
		else {
			lines.push(line);
			line = rest;
		}
	}

	if (line || !lines.length) lines.push(line);

	return lines;
}

// One table row as text lines: each cell wrapped to its column, borders on every line.
export function wrapped_row_lines(
	cells: string[],
	widths: number[],
): string[] {
	const wrapped = widths.map((w, c) => wrap_text(cells[c] ?? '', w));
	const height = Math.max(1, ...wrapped.map((w) => w.length));

	return Array.from(
		{ length: height },
		(_, i) =>
			'│' +
			widths
				.map((w, c) => {
					const text = wrapped[c][i] ?? '';

					return (
						' ' + text + ' '.repeat(w - Bun.stringWidth(text)) + ' '
					);
				})
				.join('│') +
			'│',
	);
}

// A line with no spaces after its two-character diff prefix cannot wrap; cut it with an ellipsis.
export function clip_unbroken(line: string, width: number): string {
	if (Bun.stringWidth(line) <= width || /\s/.test(line.slice(2)))
		return line;

	let out = '';

	for (const ch of line) {
		if (Bun.stringWidth(out + ch) > width - 1) break;
		out += ch;
	}

	return out + '…';
}
