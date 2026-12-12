// Output stays closed unless the user opens it or the command fails.
import type { ChatMessage, CommandRun } from '@svarness/core';
import { fromStore, writable } from 'svelte/store';
import {
	command_label,
	fit_command,
	opens_failed,
	output_summary,
} from './command.ts';

type WithCommands = Pick<ChatMessage, 'commands' | 'role'>;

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

// A live row can open before it has output. When it finishes silently
// there's no output toggle left, so don't pin an empty card in the group.
export const is_open = (run: CommandRun) =>
	(run.status === 'running' || !!run.output) &&
	(fold_for(run).current ?? opens_failed(run));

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

// While running, the command itself opens the output. Keep long scripts
// short even on wide screens; opening the row shows the full command.
export function output_toggle(
	run: CommandRun,
	open: boolean,
	room = Infinity,
) {
	const key = newest_run(source()) === run ? ' · ^O' : '';

	if (!open && run.status === 'running') {
		const width = Math.min(room, 80) - 2 - key.length;

		return `▸ ${command_label(run)} ${fit_command(run, width)}${key}`;
	}

	return `${open ? '▼' : '▶'} ${output_summary(run)}${key}`;
}

// The conversation's messages, read where the cards are drawn.
let source: () => readonly WithCommands[] = () => [];

export const track_messages = (messages: typeof source) =>
	(source = messages);

// The hint and Ctrl+O target the same card without copying the transcript.
function newest_run(messages: readonly WithCommands[]) {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];

		if (message.role !== 'assistant') continue;

		const run = message.commands?.findLast(
			(c) => c.status === 'running' || c.output,
		);

		if (run) return run;
	}
}

export function output_key(
	key: { ctrl: boolean; name: string },
	chat: { messages: readonly WithCommands[] },
) {
	if (!key.ctrl || key.name !== 'o') return false;
	const run = newest_run(chat.messages);

	if (run) flip(run);

	return !!run;
}
