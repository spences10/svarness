import { thinking_block, type Conversation } from '@svarness/core';
import {
	clip_text,
	format_elapsed,
	thinking_header,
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
	['run_command', progress.shell],
	['read', 'Reading files…'],
	['list', 'Listing files…'],
	['edit_file', 'Editing files…'],
	['write_file', 'Writing files…'],
]);

export function status_text(
	chat: Pick<
		Conversation,
		'phase' | 'run_started_at' | 'messages' | 'activity'
	>,
	busy: string,
	{
		clock = now,
		spinner,
	}: { clock?: () => number; spinner?: () => string } = {},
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
			return thinking_header(
				thought.text,
				elapsed(thought.started_at),
			);

		const glyph = spinner?.();

		return (
			(glyph ? glyph + ' ' : '') + 'Working…' + timer(run_started_at)
		);
	}

	const time = timer(run_started_at);

	return `${progress[phase]}${time}${time && ' ·'} Esc to stop`;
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
}): string {
	const busy_keys = 'Enter queue · Ctrl+Enter now · Esc stop';

	return [
		idle && suggestion && 'Tab take suggestion',
		pins && '^X unpin',
		!idle && (shell ? 'Enter queue · Esc stop' : busy_keys),
		'/ commands',
		'^G compose',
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
