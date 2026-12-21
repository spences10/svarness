import {
	RenderableEvents,
	type KeyEvent,
	type TextareaRenderable,
} from 'opentui-svelte/core';

function jump(
	input: TextareaRenderable,
	char: string,
	backward: boolean,
) {
	const { editBuffer, cursorOffset, logicalCursor } = input;
	const start = editBuffer.getLineStartOffset(logicalCursor.row);
	const line = input.getTextRange(start, editBuffer.getEOL().offset);

	const column =
		editBuffer.cellOffsetToStringIndex(cursorOffset) -
		editBuffer.cellOffsetToStringIndex(start);

	const index = backward
		? line.slice(0, column).lastIndexOf(char)
		: line.indexOf(char, column + 1);

	if (index >= 0)
		input.cursorOffset = editBuffer.stringIndexToCellOffset(
			editBuffer.cellOffsetToStringIndex(start) + index,
		);
}

export function character_jump() {
	let target: KeyEvent | undefined;
	let backward = false;

	return (input: TextareaRenderable, key: KeyEvent) => {
		const armed = target === key;
		target = undefined;
		const chord = key.ctrl && !key.shift && key.name === ']';

		if (armed) {
			if (chord) return true;
			const char = key.name === 'space' ? ' ' : key.sequence;

			if (key.ctrl || key.meta || !/^[^\p{Cc}]$/u.test(char))
				return false;
			jump(input, char, backward);

			return true;
		}

		if (!chord) return false;
		backward = key.meta;
		const { keyInput } = input.ctx;

		function cancel() {
			keyInput.off('keypress', next);
			keyInput.off('paste', cancel);
			input.off(RenderableEvents.BLURRED, cancel);
			input.off(RenderableEvents.DESTROYED, cancel);
		}

		// Esc must not close a view or stop a running turn. All other keys
		// still pass through extension and app handlers before the textarea.
		function next(event: KeyEvent) {
			cancel();

			if (event.name === 'escape') event.preventDefault();
			else target = event;
		}

		keyInput.prependListener('keypress', next);
		keyInput.on('paste', cancel);
		input.on(RenderableEvents.BLURRED, cancel);
		input.on(RenderableEvents.DESTROYED, cancel);

		return true;
	};
}
