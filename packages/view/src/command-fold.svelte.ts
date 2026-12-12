// Which command cards show their output. A finished card is collapsed to one
// line unless it failed; a click or Ctrl+O flips it. A running card shows a
// short live tail until it is flipped open.
import type { ChatMessage, CommandRun } from '@svarness/core';
import {
	command_detail,
	command_label,
	command_one_line,
	cut_to,
	opens_failed,
	output_summary,
} from '@svarness/view';
import { fromStore, writable } from 'svelte/store';

type WithCommands = Pick<ChatMessage, 'commands' | 'role'>;

// Lines of live output shown under a running command.
export const live_lines = 3;

// First read can be inside a derived, which wouldn't track a $state created there.
const folds = new WeakMap<
	CommandRun,
	{ current: boolean | undefined }
>();

function fold_for(run: CommandRun) {
	const existing = folds.get(run);

	if (existing) return existing;
	const fold = fromStore(writable<boolean | undefined>());
	folds.set(run, fold);

	return fold;
}

// Explicit choices survive a change from running to failed.
export const is_open = (run: CommandRun) =>
	fold_for(run).current ?? opens_failed(run);

export function flip(run: CommandRun) {
	fold_for(run).current = !is_open(run);
}

// Commands are append-only within a reply. Wire updates replace their objects.
export function carry_command_folds(
	previous: WithCommands,
	next: WithCommands,
) {
	previous.commands?.forEach((run, index) => {
		const fold = folds.get(run);
		const replacement = next.commands?.[index];

		if (fold && replacement) folds.set(replacement, fold);
	});
}

// "▶ Output (12 lines)": the line that opens and closes the output.
export function output_toggle(run: CommandRun, open: boolean) {
	const key = is_newest(run) ? ' · ^O' : '';

	return `${open ? '▼' : '▶'} ${output_summary(run)}${key}`;
}

// The command text that fits beside the status and the exit and time, cut
// with an ellipsis; the status, exit code and duration always stay in view.
export function fit_command(run: CommandRun, room: number) {
	const detail = command_detail(run);

	const used =
		command_label(run).length + 3 + (detail ? detail.length + 1 : 0);

	return cut_to(
		command_one_line(run.command),
		Math.max(1, room - used),
	);
}

// The conversation's messages, read where the cards are drawn.
let source: () => readonly WithCommands[] = () => [];

export const track_messages = (messages: typeof source) =>
	(source = messages);

// Ctrl+O answers for this card only.
const is_newest = (run: CommandRun) => newest_run(source()) === run;

// The newest card with output, in the newest reply that has one.
function newest_run(messages: readonly WithCommands[]) {
	for (const message of messages.toReversed()) {
		if (message.role !== 'assistant') continue;
		const run = message.commands?.findLast((c) => c.output);

		if (run) return run;
	}
}

export function toggle_newest(messages: readonly WithCommands[]) {
	const run = newest_run(messages);

	if (run) flip(run);

	return !!run;
}

// Ctrl+O opens or closes the output of the newest command card.
export const output_key = (
	key: { ctrl: boolean; name: string },
	chat: { messages: readonly WithCommands[] },
) => key.ctrl && key.name === 'o' && toggle_newest(chat.messages);
