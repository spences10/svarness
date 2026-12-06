// Which command cards show their output. A finished card is collapsed to one
// line unless it failed; a click or Ctrl+O flips it. A running card shows a
// short live tail until it is flipped open.
import type {
	ChatMessage,
	CommandRun,
	Conversation,
} from '@svarness/core';
import {
	command_detail,
	command_label,
	command_tone,
} from '@svarness/view';
import { SvelteSet } from 'svelte/reactivity';

// Lines of live output shown under a running command.
export const live_lines = 3;

const flipped = new SvelteSet<CommandRun>();

// A failed command opens so its error is in view.
export const opens_failed = (run: CommandRun) =>
	command_tone(run) === 'danger';

export const is_open = (run: CommandRun) =>
	opens_failed(run) !== flipped.has(run);

export function flip(run: CommandRun) {
	if (!flipped.delete(run)) flipped.add(run);
}

export function output_line_count(output: string) {
	return output ? output.replace(/\n$/, '').split('\n').length : 0;
}

// "▶ Output (12 lines)": the line that opens and closes the output.
export function output_toggle(run: CommandRun, open: boolean) {
	const key = is_newest(run) ? ' · ^O' : '';
	const count = output_line_count(run.output);
	const noun = count === 1 ? 'line' : 'lines';
	const size = run.status === 'running' ? 'live' : `${count} ${noun}`;

	return `${open ? '▼' : '▶'} Output (${size})${key}`;
}

// The command text that fits beside the status and the exit and time, cut
// with an ellipsis; the status, exit code and duration always stay in view.
export function fit_command(run: CommandRun, room: number) {
	const detail = command_detail(run);

	const used =
		command_label(run).length + 3 + (detail ? detail.length + 1 : 0);

	const text = run.command.replace(/\s*\n\s*/g, ' ');
	const space = Math.max(1, room - used);

	return text.length <= space ? text : `${text.slice(0, space - 1)}…`;
}

// The conversation's messages, read where the cards are drawn.
let source: () => readonly ChatMessage[] = () => [];

export const track_messages = (messages: typeof source) =>
	(source = messages);

// Ctrl+O answers for this card only.
const is_newest = (run: CommandRun) => newest_run(source()) === run;

// The newest card that has left review, in the newest reply that has one.
function newest_run(messages: readonly ChatMessage[]) {
	for (const message of messages.toReversed()) {
		const run = message.commands?.findLast(
			(c) => c.status !== 'pending' && c.output,
		);

		if (run) return run;
	}
}

export function toggle_newest(messages: readonly ChatMessage[]) {
	const run = newest_run(messages);

	if (run) flip(run);

	return !!run;
}

// Ctrl+O opens or closes the output of the newest command card.
export const output_key = (
	key: { ctrl: boolean; name: string },
	chat: Pick<Conversation, 'messages'>,
) => key.ctrl && key.name === 'o' && toggle_newest(chat.messages);
