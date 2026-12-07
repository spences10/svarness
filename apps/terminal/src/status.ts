import type { Conversation } from '@svarness/core';
import { format_elapsed } from '@svarness/view';
import { now } from './clock.svelte';

// The words in the composer's title: what the app is doing right now.
// `clock` is read only while a turn runs, to show how long it has gone;
// the prompts that wait for an answer leave the time out.
export function status_text(
	chat: Pick<
		Conversation,
		'activity' | 'phase' | 'round_limit' | 'run_started_at'
	>,
	busy: string,
	reviewing: boolean,
	clock: () => number = now,
) {
	if (busy) return busy;

	if (reviewing) return 'Review required';

	if (chat.round_limit)
		return `Continue for another ${chat.round_limit} rounds? Enter continues · Esc stops`;

	const time =
		chat.run_started_at !== undefined
			? format_elapsed(Math.max(0, clock() - chat.run_started_at))
			: '';

	if (chat.activity)
		return 'Using ' + chat.activity + (time && ` · ${time}`);

	const stop = time ? ` ${time} · Esc to stop` : ' Esc to stop';

	if (chat.phase === 'reverting') return 'Reverting files…' + stop;

	if (chat.phase === 'replying') return 'Replying…' + stop;

	if (chat.phase === 'checking') return 'Running check…' + stop;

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

// The session name as it sits at the right of the composer's top border,
// padded with a space each side. Cut with an ellipsis to the room the
// status title leaves; empty when there is no name or too little room.
export function name_label(
	name: string,
	status: string,
	width: number,
) {
	// Corners, a rule column either side, and the status title with its
	// padding when there is one.
	const left = status === 'Ready' ? 0 : Bun.stringWidth(status) + 2;
	const room = width - 4 - left - 1 - 2;

	if (!name || room < 4) return '';

	return `\u00a0${clip_label(name, room)}\u00a0`;
}
