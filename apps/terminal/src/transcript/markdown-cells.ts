import {
	inline_role,
	MarkdownNode,
	plain_text,
	type MarkdownChild,
} from '@svarness/markdown';
import { link_href, link_target } from './markdown-text.ts';
import { string_width } from '../string-width.ts';

export type CellStyle = {
	fg?: string;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
	strike?: boolean;
	href?: string;
};

// A run of cell text with one style.
export type Piece = { text: string; style: CellStyle };

export type CellColors = {
	code: string;
	link: string;
	muted: string;
};

// Flatten a cell's inline nodes into styled runs on one line.
export function cell_pieces(
	children: MarkdownChild[],
	parent: MarkdownNode,
	colors: CellColors,
	style: CellStyle = {},
	out: Piece[] = [],
): Piece[] {
	for (const child of children) {
		if (!(child instanceof MarkdownNode)) {
			out.push({ text: child, style });
			continue;
		}

		const next = (extra: CellStyle) =>
			cell_pieces(
				child.children,
				child,
				colors,
				{ ...style, ...extra },
				out,
			);

		switch (inline_role(child, parent)) {
			case 'strong':
				next({ bold: true });
				break;
			case 'emphasis':
				next({ italic: true });
				break;
			case 'strikethrough':
				next({ strike: true });
				break;
			case 'code':
				out.push({
					text: plain_text(child),
					style: { ...style, fg: colors.code },
				});
				break;
			case 'link': {
				next({
					fg: colors.link,
					underline: true,
					href: link_href(child) || undefined,
				});

				const target = link_target(child);

				if (target)
					out.push({
						text: ` (${target})`,
						style: { ...style, fg: colors.muted },
					});
				break;
			}

			case 'image':
				out.push({
					text: `[image: ${plain_text(child)}]`,
					style: { ...style, fg: colors.muted },
				});
				break;
			case 'break':
			case 'soft_break':
				out.push({ text: ' ', style });
				break;
			case 'literal':
				out.push({ text: plain_text(child), style });
				break;
			default:
				if (child.kind === 'footnote_reference')
					out.push({
						text: `[^${String(child.attrs.label)}]`,
						style: { ...style, fg: colors.muted },
					});
				else if (child.kind !== 'html_comment') next({});
		}
	}

	return out;
}

type Char = { ch: string; style: CellStyle };

// Wrap styled runs into lines of at most `width` columns: at spaces, and inside words
// longer than a line. Returns each line as styled runs plus its used width.
export function wrap_pieces(
	pieces: Piece[],
	width: number,
): { pieces: Piece[]; used: number }[] {
	const words: Char[][] = [];
	let word: Char[] = [];

	for (const { text, style } of pieces)
		for (const ch of text) {
			if (/\s/.test(ch)) {
				if (word.length) words.push(word);
				word = [];
			} else word.push({ ch, style });
		}

	if (word.length) words.push(word);

	const lines: Char[][] = [];
	let line: Char[] = [];

	const wide = (chars: Char[]) =>
		string_width(chars.map((c) => c.ch).join(''));

	const flush = () => {
		lines.push(line);
		line = [];
	};

	for (let rest of words) {
		while (wide(rest) > width) {
			let take = 0;

			while (
				take < rest.length &&
				wide(rest.slice(0, take + 1)) <= width
			)
				take++;

			take ||= 1;

			if (line.length) flush();
			lines.push(rest.slice(0, take));
			rest = rest.slice(take);
		}

		if (!rest.length) continue;

		if (!line.length) line = rest;
		else if (wide(line) + 1 + wide(rest) <= width)
			line = [
				...line,
				{ ch: ' ', style: line[line.length - 1].style },
				...rest,
			];
		else {
			flush();
			line = rest;
		}
	}

	if (line.length || !lines.length) flush();

	return lines.map((chars) => {
		const out: Piece[] = [];

		for (const { ch, style } of chars) {
			const last = out.at(-1);

			if (last && last.style === style) last.text += ch;
			else out.push({ text: ch, style });
		}

		return { pieces: out, used: wide(chars) };
	});
}
