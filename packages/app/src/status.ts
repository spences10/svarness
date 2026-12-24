import { thinking_block, type Conversation } from '@svarness/core';
import type { Thinking } from '@svarness/domain';
import {
	clip_text,
	format_elapsed,
	shortcuts,
	thinking_heading,
} from '@svarness/presentation';
import { now } from './clock.svelte.ts';
import { string_width } from './string-width.ts';

export const ready_text = 'Ready';

const progress = {
	shell: 'Running command…',
	checking: 'Reviewing changes…',
	compacting: 'Compacting the conversation…',
	reverting: 'Reverting files…',
};

const tool_progress = new Map([
	['compact', progress.compacting],
	['run_command', progress.shell],
	['read', 'Reading files…'],
	['list', 'Listing files…'],
	['edit_file', 'Editing files…'],
	['write_file', 'Writing files…'],
]);

const heading_hold_ms = 3000;

/** Keeps a thinking heading on screen long enough to read. */
export function held_heading(clock: () => number = now) {
	let block = 0;
	let shown = '';
	let since = 0;

	return ({
		text,
		started_at,
	}: Pick<Thinking, 'text' | 'started_at'>) => {
		if (started_at !== block) {
			block = started_at;
			shown = '';
		}

		const next = thinking_heading(text) ?? '';
		const at = clock();

		if (next !== shown && (!shown || at - since >= heading_hold_ms)) {
			shown = next;
			since = at;
		}

		return shown;
	};
}

export function status_text(
	chat: Pick<
		Conversation,
		'phase' | 'run_started_at' | 'messages' | 'activity'
	>,
	busy: string,
	clock: () => number = now,
	heading = held_heading(clock),
) {
	const { phase, run_started_at } = chat;

	if (busy) return busy;

	if (phase === 'idle') return ready_text;

	const elapsed = (start: number) => Math.max(0, clock() - start);

	const timer = (start?: number) =>
		start === undefined ? '' : ' ' + format_elapsed(elapsed(start));

	if (phase === 'replying') {
		const reply = chat.messages.at(-1);
		const run = reply?.commands?.at(-1);

		if (run?.status === 'running')
			return progress.shell + timer(run.started_at);

		if (chat.activity) {
			const { name, started_at } = chat.activity;

			return (
				(tool_progress.get(name) ?? 'Running tool…') +
				timer(started_at)
			);
		}

		const thought = reply && thinking_block(reply);

		if (thought && thought.ms === undefined)
			return [
				'Thinking…' + timer(thought.started_at),
				heading(thought),
			]
				.filter(Boolean)
				.join(' • ');

		return 'Working…' + timer(run_started_at);
	}

	const time = timer(run_started_at);

	return `${progress[phase]}${time}  Esc to stop`;
}

export const clip_label = (label: string, width: number) =>
	clip_text(label, width, string_width);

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
}) {
	return shortcuts(
		idle && suggestion && ['Tab', 'take suggestion'],
		pins && ['^X', 'unpin'],
		!idle && ['Enter', 'queue'],
		!idle && !shell && ['Ctrl+Enter', 'now'],
		!idle && ['Esc', 'stop'],
		['/', 'commands'],
		['^G', 'compose'],
		['^T', 'thinking'],
		idle && ['^Z', 'undo'],
		['F2', 'settings'],
		idle && ['^C ^C', 'quit'],
	);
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

export function jump_hint(
	width: number,
	status: string,
	name: string,
) {
	const full = ' ↓ Jump to bottom  Ctrl+End ';

	const side = (text: string) =>
		Math.floor((width - string_width(text)) / 2);

	// Leave a border cell between the centred hint and each padded label.
	const label = Math.max(
		status === ready_text ? 0 : string_width(status),
		string_width(name),
	);

	const text = side(full) >= label + 5 ? full : ' ↓ Ctrl+End ';
	const room = side(text) - 5;

	if (room < 0) return;

	return {
		text: text.replaceAll(' ', '\u00a0'),
		left: side(text) - 1,
		room,
	};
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
