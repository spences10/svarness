import type { Conversation } from '@svarness/core';
import { format_elapsed } from '@svarness/presentation';
import { now } from './clock.svelte.ts';
import { string_width } from './string-width.ts';

export const ready_text = 'Ready';

const progress = {
	shell: 'Running command…',
	checking: 'Reviewing changes…',
	compacting: 'Compacting the conversation…',
	reverting: 'Reverting files…',
};

// The words in the composer's title: what the app is doing right now.
// `clock` is read only while a turn runs, to show how long it has gone.
export function status_text(
	chat: Pick<Conversation, 'phase' | 'run_started_at'>,
	busy: string,
	clock: () => number = now,
) {
	const { phase, run_started_at } = chat;

	if (busy) return busy;

	if (phase === 'idle') return ready_text;

	const time =
		run_started_at === undefined
			? ''
			: ` ${format_elapsed(Math.max(0, clock() - run_started_at))}`;

	if (phase === 'replying') return 'Working…' + time;

	return `${progress[phase]}${time}${time && ' ·'} Esc to stop`;
}

// Cuts a label to fit the columns left for it, ending in an ellipsis.
export function clip_label(label: string, width: number): string {
	if (string_width(label) <= width) return label;

	if (width < 1) return '';

	let out = '';

	for (const ch of label) {
		if (string_width(out + ch) > width - 1) break;
		out += ch;
	}

	return out + '…';
}

// The key line under the terminal composer.
export function key_hints({
	idle,
	suggestion,
	pins,
	enter_queues,
	shell,
}: {
	shell?: boolean;
	idle: boolean;
	suggestion?: boolean;
	pins?: boolean;
	enter_queues?: boolean;
}): string {
	const busy_keys = enter_queues
		? 'Enter queue · ^Enter steer · Esc stop'
		: 'Enter steer · ^Enter queue · Esc stop';

	return [
		idle && suggestion && 'Tab take suggestion',
		pins && '^X unpin',
		!idle && (shell ? 'Enter queue · Esc stop' : busy_keys),
		'/ commands',
		'^T thinking',
		idle && '^Z undo',
		'F2 settings',
		idle && '^C ^C quit',
	]
		.filter(Boolean)
		.join(' · ');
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
// padded with a space each side. Cut with an ellipsis to the room the title
// on the left leaves; empty when there is no name or too little room.
export function name_label(
	name: string,
	title: string,
	width: number,
) {
	// Corners, a rule column either side, and the title with its padding
	// when there is one.
	const left = title ? string_width(title) + 2 : 0;
	const room = width - 4 - left - 1 - 2;

	if (!name || room < 4) return '';

	return `\u00a0${clip_label(name, room)}\u00a0`;
}
