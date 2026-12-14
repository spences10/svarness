// How your own message is shown: as typed. Only backtick fences and backtick
// code spans are read; everything else (`~~~`, tabs, `::name(...)`, `{x}`,
// `<tag>`, `import`, `#`, `*`, `_`, `[a](b)`, backslashes) is text, kept
// character for character. The reply's markdown parser never sees it, so no
// text a person types can become a directive, widget, view, link or image.
// The model gets the raw message; this only decides how it is drawn.
//
// A fence is three or more backticks at the start of a line (up to three
// spaces of indentation), closed by a line of at least as many, or by the end
// of the message. A code span is a run of backticks closed by a run of the
// same length on the same line. CRLF is shown as LF; a lone CR, which a
// terminal would act on (progress bars redraw a line with it), is shown as a
// visible mark and never passed on.

import { line_noun } from './format.ts';

export const more_lines_text = (count: number) =>
	`${count} more ${line_noun(count)}`;

export const more_lines_hint = ' · click or ^T';

// What a lone carriage return is shown as.
export const carriage_return_mark = '␍';

export type MessagePiece = { text: string; code: boolean };

export type MessageBlock =
	| { kind: 'text'; pieces: MessagePiece[] }
	| { kind: 'fence'; code: string; info: string };

const fence_open = /^ {0,3}(`{3,})([^`]*)$/;
const fence_close = /^ {0,3}(`{3,})[ \t]*$/;

// One line of text cut into plain and code-span pieces.
function span_pieces(line: string): MessagePiece[] {
	const pieces: MessagePiece[] = [];
	let plain = '';
	let at = 0;

	while (at < line.length) {
		if (line[at] !== '`') {
			plain += line[at++];
			continue;
		}

		let end = at;

		while (line[end] === '`') end++;

		const run = end - at;
		let close = end;
		let found = -1;

		while (close < line.length) {
			if (line[close] !== '`') {
				close++;
				continue;
			}

			let stop = close;

			while (line[stop] === '`') stop++;

			if (stop - close === run) {
				found = close;
				break;
			}

			close = stop;
		}

		if (found < 0) {
			plain += line.slice(at, end);
			at = end;
			continue;
		}

		if (plain) pieces.push({ text: plain, code: false });

		plain = '';
		pieces.push({ text: line.slice(end, found), code: true });
		at = found + run;
	}

	if (plain) pieces.push({ text: plain, code: false });

	return pieces;
}

// Lines of plain text as pieces, the lines joined by newlines inside pieces.
function text_block(lines: string[]): MessageBlock | undefined {
	if (lines.length === 1 && !lines[0]) return;

	const pieces: MessagePiece[] = [];

	lines.forEach((line, i) => {
		if (i) pieces.push({ text: '\n', code: false });

		pieces.push(...span_pieces(line));
	});

	return { kind: 'text', pieces: merge_plain(pieces) };
}

// Neighbouring plain pieces become one.
function merge_plain(pieces: MessagePiece[]): MessagePiece[] {
	const out: MessagePiece[] = [];

	for (const piece of pieces) {
		const last = out.at(-1);

		if (last && !last.code && !piece.code) last.text += piece.text;
		else out.push({ ...piece });
	}

	return out;
}

export function split_message(text: string): MessageBlock[] {
	const lines = text
		.replace(/\r\n/g, '\n')
		.replace(/\r/g, carriage_return_mark)
		.split('\n');

	const blocks: MessageBlock[] = [];
	let plain: string[] = [];

	const flush = () => {
		const block = plain.length ? text_block(plain) : undefined;

		if (block) blocks.push(block);

		plain = [];
	};

	for (let i = 0; i < lines.length; i++) {
		const open = fence_open.exec(lines[i]);

		if (!open) {
			plain.push(lines[i]);
			continue;
		}

		flush();

		const body: string[] = [];

		for (i++; i < lines.length; i++) {
			const close = fence_close.exec(lines[i]);

			if (close && close[1].length >= open[1].length) break;

			body.push(lines[i]);
		}

		blocks.push({
			kind: 'fence',
			code: body.join('\n'),
			info: open[2].trim(),
		});
	}

	flush();

	return blocks;
}

const text_line_count = (text: string) => text.split('\n').length;

export const block_lines = (block: MessageBlock) =>
	block.kind === 'fence'
		? text_line_count(block.code)
		: text_line_count(block.pieces.map((p) => p.text).join(''));

// A text block's pieces as one list of pieces per line, and back.
function to_lines(pieces: MessagePiece[]): MessagePiece[][] {
	const lines: MessagePiece[][] = [[]];

	for (const piece of pieces) {
		if (piece.code) {
			lines.at(-1)?.push(piece);
			continue;
		}

		piece.text.split('\n').forEach((part, i) => {
			if (i) lines.push([]);

			if (part) lines.at(-1)?.push({ text: part, code: false });
		});
	}

	return lines;
}

function from_lines(lines: MessagePiece[][]): MessagePiece[] {
	const pieces: MessagePiece[] = [];

	lines.forEach((line, i) => {
		if (i) pieces.push({ text: '\n', code: false });

		pieces.push(...line);
	});

	return merge_plain(pieces);
}

// A long message cut after `max` lines: the blocks kept, the blocks hidden and
// how many lines are hidden. A fence cut in two stays a fence in both halves.
export function cap_message(blocks: MessageBlock[], max: number) {
	const total = blocks.reduce((n, b) => n + block_lines(b), 0);

	if (!(total > max)) return { head: blocks, rest: [], hidden: 0 };

	const head: MessageBlock[] = [];
	const rest: MessageBlock[] = [];
	let left = max;

	for (const block of blocks) {
		const lines = block_lines(block);

		if (left >= lines) {
			head.push(block);
			left -= lines;
			continue;
		}

		if (left > 0 && block.kind === 'fence') {
			const code = block.code.split('\n');

			head.push({ ...block, code: code.slice(0, left).join('\n') });
			rest.push({ ...block, code: code.slice(left).join('\n') });
		} else if (left > 0 && block.kind === 'text') {
			const lines = to_lines(block.pieces);

			head.push({
				kind: 'text',
				pieces: from_lines(lines.slice(0, left)),
			});
			rest.push({
				kind: 'text',
				pieces: from_lines(lines.slice(left)),
			});
		} else {
			rest.push(block);
		}

		left = 0;
	}

	return { head, rest, hidden: total - max };
}
