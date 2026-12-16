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

export function key_hints({
	idle,
	suggestion,
	pins,
	shell,
}: {
	shell?: boolean;
	idle: boolean;
	suggestion?: boolean;
	pins?: boolean;
}): string {
	const busy_keys = 'Enter queue · Ctrl+Enter now · Esc stop';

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
	composer.cursorOffset = composer.editBuffer.stringIndexToCellOffset(
		taken.length,
	);
	chat.dismiss_suggestion();

	return true;
}

export function name_label(
	name: string,
	title: string,
	width: number,
) {
	const left = title ? string_width(title) + 2 : 0;

	return border_label(name, width - 4 - left - 1 - 2);
}

export function border_label(name: string, room: number) {
	if (!name || room < 4) return '';

	return `\u00a0${clip_label(name, room)}\u00a0`;
}
