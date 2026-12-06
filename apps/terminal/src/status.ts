import type { Conversation } from '@svarness/core';
import { has_output } from './command-fold.svelte';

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
	chat: Pick<Conversation, 'suggestion' | 'messages'>,
) {
	return (
		(idle && chat.suggestion ? 'Tab take suggestion · ' : '') +
		(has_output(chat.messages) ? '^O output · ' : '') +
		(pins ? '^X unpin · ' : '') +
		(idle
			? '/ commands · ⇧Tab mode · ^T thinking · ^Z undo · F2 settings · ^C quit'
			: 'Enter queue · ⌥Enter steer · Esc stop · / commands · ^T thinking · F2 settings')
	);
}

// Tab in the composer: take the suggested prompt. It fills the composer and
// never sends, and does nothing when there is no suggestion or the user has
// already typed something. A picker owns Tab while it is open, so the caller
// only reaches this when none is.
export function tab_key(
	chat: Pick<Conversation, 'suggestion' | 'dismiss_suggestion'>,
	composer: { plainText: string; setText(text: string): void },
): boolean {
	if (!chat.suggestion || composer.plainText) return false;
	composer.setText(chat.suggestion);
	chat.dismiss_suggestion();

	return true;
}
