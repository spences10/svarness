// The composer's placeholder, or the suggested prompt in its place. A
// textarea only shows a placeholder while it is empty, so the ghost text
// needs no other condition.
export function composer_hint(
	idle: boolean,
	suggestion: string,
): string {
	if (!idle) return 'Enter queues · ^Enter steers this turn…';

	return suggestion || 'Ask a question · @ file · / command…';
}

// Ctrl+Enter steers. Alt+Enter does too, unadvertised: a terminal without the
// kitty keyboard protocol sends Ctrl+Enter as plain Enter, but still tells
// Alt+Enter apart.
export function steer_key(key: {
	name: string;
	ctrl: boolean;
	meta: boolean;
}): boolean {
	return (
		(key.ctrl || key.meta) &&
		(key.name === 'return' || key.name === 'kpenter')
	);
}

// Replaces the composer's text and puts the caret at `caret` (default: the
// end). Cells, not characters: the text may hold wide characters.
export function set_draft(
	input: {
		replaceText(text: string): void;
		cursorOffset: number;
		editBuffer: { stringIndexToCellOffset(index: number): number };
	},
	text: string,
	caret = text.length,
) {
	input.replaceText(text);
	input.cursorOffset =
		input.editBuffer.stringIndexToCellOffset(caret);
}
