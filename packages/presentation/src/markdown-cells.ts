import {
	inline_role,
	MarkdownNode,
	plain_text,
	type MarkdownChild,
} from '@svarness/markdown';
import { read_directive } from './directive-data.ts';
import {
	fit_widths,
	has_scheme,
	href_of,
	link_target,
	nodes_of,
	shown_text,
	type LinkResolver,
	type TextWidth,
} from './markdown-text.ts';
import type { ThemeColors } from './theme.ts';

export type CellStyle = {
	fg?: string;
	bg?: string;
	bold?: boolean;
	italic?: boolean;
	strike?: boolean;
	href?: string;
};

// A run of cell text with one style.
export type Piece = { text: string; style: CellStyle };

export type CellColors = ThemeColors & {
	code: string;
	link: string;
};

// Inline directives change the style, never the width of the label.
// Unknown or incomplete directives keep their label without decoration.
export function inline_directive_style(
	node: MarkdownNode,
	colors: CellColors,
	resolve: LinkResolver,
): CellStyle {
	const { name, checked } = read_directive(node);

	if (!checked.ok) return {};

	if (name === 'key')
		return { fg: colors.text, bg: colors.surface, bold: true };

	if (name === 'status') {
		const { kind } = checked.args;

		const bg =
			kind === 'success' || kind === 'warning' || kind === 'danger'
				? colors[kind]
				: colors.accent;

		return { fg: colors.surface, bg, bold: true };
	}

	if (name === 'file') {
		const path = String(checked.args.path);
		const href = !has_scheme(path) && resolve(path, 'path');

		if (href) return { fg: colors.link, href };
	}

	return {};
}

// Flatten a cell's inline nodes into styled runs on one line.
export function cell_pieces(
	children: MarkdownChild[],
	parent: MarkdownNode,
	colors: CellColors,
	resolve: LinkResolver,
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
				resolve,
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
			case 'directive':
				out.push({
					text: plain_text(child),
					style: {
						...style,
						...inline_directive_style(child, colors, resolve),
					},
				});
				break;
			case 'code':
				out.push({
					text: plain_text(child),
					style: { ...style, fg: colors.code },
				});
				break;
			case 'link': {
				const href = resolve(href_of(child)) || undefined;
				next({ fg: colors.link, href });

				const target = link_target(child, resolve);

				if (target)
					out.push({
						text: ` (${target})`,
						style: { ...style, fg: colors.muted, href },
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
	text_width: TextWidth,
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
		text_width(chars.map((c) => c.ch).join(''));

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
		else if (wide(line) + 1 + wide(rest) <= width) {
			// Only spaces within the same run share its background or link.
			const last = line[line.length - 1].style;
			const style = last === rest[0].style ? last : {};
			line = [...line, { ch: ' ', style }, ...rest];
		} else {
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

const cells_of = (row: MarkdownNode) => nodes_of(row, 'table_cell');

export type TableLayout = {
	head: MarkdownNode[][];
	body: MarkdownNode[][];
	// Column widths fitted to the room, and as the text asks for them.
	widths: number[];
	natural: number[];
};

// The rows of a table and the width of each column in cells, fitted to `available`.
export function table_layout(
	table: MarkdownNode,
	available: number,
	resolve: LinkResolver,
	text_width: TextWidth,
): TableLayout {
	const head = nodes_of(table, 'table_header').map(cells_of);
	const body = nodes_of(table, 'table_row').map(cells_of);
	const rows = [...head, ...body];
	const columns = Math.max(0, ...rows.map((r) => r.length));

	const natural = Array.from({ length: columns }, (_, c) =>
		Math.max(
			1,
			...rows.map((row) =>
				row[c] ? text_width(cell_text(row[c], resolve)) : 0,
			),
		),
	);

	return {
		head,
		body,
		widths: fit_widths(natural, available),
		natural,
	};
}

const cell_text = (cell: MarkdownNode, resolve: LinkResolver) =>
	cell.children.map((x) => shown_text(x, cell, resolve)).join('');

// The spaces either side of a cell's text in a column `width` wide, by the column's alignment.
export function cell_padding(
	cell: MarkdownNode | undefined,
	width: number,
	align: unknown,
	resolve: LinkResolver,
	text_width: TextWidth,
): [string, string] {
	const used = cell ? text_width(cell_text(cell, resolve)) : 0;
	const spare = width - used;
	let before = 0;

	if (align === 'right') before = spare;
	else if (align === 'center') before = Math.floor(spare / 2);

	return [' '.repeat(before + 1), ' '.repeat(spare - before + 1)];
}

// A horizontal table rule: corners and joints around runs of ─.
export const table_rule = (
	left: string,
	mid: string,
	right: string,
	widths: number[],
) => left + widths.map((w) => '─'.repeat(w + 2)).join(mid) + right;
