import type { Conversation } from '@svarness/core';

// The words in the composer's title: what the app is doing right now.
export function status_text(
	chat: Pick<Conversation, 'activity' | 'phase' | 'round_limit'>,
	busy: string,
	reviewing: boolean,
) {
	if (busy) return busy;

	if (reviewing) return 'Review required';

	if (chat.round_limit)
		return `Continue for another ${chat.round_limit} rounds? Enter continues · Esc stops`;

	if (chat.activity) return 'Using ' + chat.activity;

	if (chat.phase === 'reverting')
		return 'Reverting files… Esc to stop';

	if (chat.phase === 'replying') return 'Replying… Esc to stop';

	if (chat.phase === 'checking') return 'Running check… Esc to stop';

	return 'Ready';
}

// Cuts a label to fit the columns left for it, ending in an ellipsis.
export function clip_label(label: string, width: number): string {
	if (Bun.stringWidth(label) <= width) return label;

	if (width < 1) return '';

	let out = '';

	for (const ch of label) {
		if (Bun.stringWidth(out + ch) > width - 1) break;
		out += ch;
	}

	return out + '…';
}

// The key line under the composer when nothing waits for review. A
// suggested prompt names Tab first, since nothing else says Tab takes it.
export function key_hint(
	idle: boolean,
	pins: boolean,
	suggestion = false,
) {
	return (
		(idle && suggestion ? 'Tab take suggestion · ' : '') +
		(pins ? '^X unpin · ' : '') +
		(idle
			? '/ commands · ⇧Tab mode · ^T thinking · ^Z undo · F2 settings · ^C quit'
			: 'Enter queue · ^Enter steer · Esc stop · / commands · ^T thinking · F2 settings')
	);
}

// Tab in the composer: take the suggested prompt. It fills the composer and
// never sends, and does nothing when there is no suggestion or the user has
// already typed something. A picker owns Tab while it is open, so the caller
// only reaches this when none is.
export function tab_key(
	chat: Pick<Conversation, 'suggestion' | 'dismiss_suggestion'>,
	composer: {
		plainText: string;
		setText(text: string): void;
		cursorOffset: number;
		editBuffer: { stringIndexToCellOffset(index: number): number };
	},
): boolean {
	const taken = chat.suggestion;

	if (!taken || composer.plainText) return false;
	composer.setText(taken);
	// setText leaves the cursor at the start of the buffer, so put it after the
	// taken text and let the user carry on typing. Cells, not characters: a
	// suggestion may hold a character wider than one cell.
	composer.cursorOffset = composer.editBuffer.stringIndexToCellOffset(
		taken.length,
	);
	chat.dismiss_suggestion();

	return true;
}
