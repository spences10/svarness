import type { TextareaRenderable } from 'opentui-svelte/core';

type Change = { at: number; insert: string; remove?: number };

// OpenTUI stores display cells; string edits use UTF-16 offsets throughout.
export function selection(input: TextareaRenderable) {
	const bounds = input.getSelection();
	const caret = input.cursorOffset;
	const { editBuffer } = input;

	return {
		start: editBuffer.cellOffsetToStringIndex(bounds?.start ?? caret),
		end: editBuffer.cellOffsetToStringIndex(bounds?.end ?? caret),
	};
}

// One history entry for a multi-site edit. replaceText drops extmarks, so
// move untouched ranges (including paste chips and paired closers) with it.
export function change(
	input: TextareaRenderable,
	changes: Change[],
	select: boolean,
) {
	const before = input.plainText;
	const { start, end } = selection(input);
	let next = '';
	let at = 0;

	for (const edit of changes) {
		next += before.slice(at, edit.at) + edit.insert;
		at = edit.at + (edit.remove ?? 0);
	}

	next += before.slice(at);

	if (before === next) return;

	function move(index: number, right: boolean) {
		let to = index;

		for (const edit of changes) {
			if (edit.at > index || (edit.at === index && !right)) break;
			to +=
				edit.insert.length -
				Math.min(edit.remove ?? 0, index - edit.at);
		}

		return to;
	}

	const { editBuffer, extmarks } = input;

	const marks = extmarks.getAll().map((mark) => ({
		mark,
		from: editBuffer.cellOffsetToStringIndex(mark.start),
		to: editBuffer.cellOffsetToStringIndex(mark.end),
	}));

	const cell = (index: number) =>
		editBuffer.stringIndexToCellOffset(index);

	editBuffer.runMutation(() => {
		input.replaceText(next);

		for (const { mark, from, to } of marks) {
			const left = move(from, true);
			const right = move(to, false);

			if (before.slice(from, to) === next.slice(left, right))
				extmarks.create({
					...mark,
					start: cell(left),
					end: cell(right),
				});
		}

		input.cursorOffset = cell(move(end, !select));

		if (select && start !== end)
			input.setSelection(cell(move(start, true)), input.cursorOffset);
	});
}
