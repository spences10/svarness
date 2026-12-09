// How a shell command is shown in the terminal and the browser twin.
import type {
	ChangeStatus,
	CommandRun,
	FileChange,
} from '@svarness/core';
import { seconds } from './format.ts';
import {
	change_labels,
	command_failed_label,
	command_ran_label,
	command_status_labels,
	created_label,
	outside_project_note,
} from './wording/index.ts';

export type CommandTone = 'success' | 'warning' | 'danger' | 'muted';

// The heading word: what happened to the command.
export function command_label(run: CommandRun) {
	if (run.status === 'done')
		return run.exit_code === 0
			? command_ran_label
			: command_failed_label;

	return command_status_labels[run.status];
}

export function command_tone(run: CommandRun): CommandTone {
	if (run.status === 'done' && run.exit_code === 0) return 'success';

	if (run.status === 'pending' || run.status === 'running')
		return 'warning';

	if (['declined', 'stopped', 'blocked'].includes(run.status))
		return 'muted';

	return 'danger';
}

// A change that makes a file that was not there.
export const is_created = (change: Pick<FileChange, 'before'>) =>
	change.before === null;

export const change_label = (
	status: ChangeStatus,
	created: boolean,
) =>
	status === 'applied' && created
		? created_label
		: change_labels[status];

// The command as a line: after a prompt, or a tool call's name and
// arguments as they are.
export const command_line = (run: CommandRun) =>
	run.tool ? run.command : `$ ${run.command}`;

// "exit 0 · 1.2s", or less while it is still going. A tool call has no
// exit code to show.
export function command_detail(run: CommandRun) {
	const parts: string[] = [];

	if (
		!run.tool &&
		run.exit_code !== undefined &&
		run.exit_code !== null
	)
		parts.push(`exit ${run.exit_code}`);

	if (run.started_at !== undefined && run.ended_at !== undefined)
		parts.push(seconds(run.ended_at - run.started_at));

	return parts.join(' · ');
}

// A past command's recorded outcome: "exit 0", or how else it ended. A
// tool call has no exit code, so it is "done" or "error".
export function command_outcome(run: CommandRun) {
	if (run.status !== 'done')
		return command_status_labels[run.status].toLowerCase();

	if (run.tool) return run.exit_code ? 'error' : 'done';

	return run.exit_code == null
		? 'no exit code'
		: `exit ${run.exit_code}`;
}

// The last `count` lines of the output, and how many came before them.
export function output_tail(output: string, count: number) {
	const lines = output.replace(/\n$/, '').split('\n');

	if (!output) return { lines: [], hidden: 0 };
	const shown = count > 0 ? lines.slice(-count) : lines;

	return { lines: shown, hidden: lines.length - shown.length };
}

// Why a change waiting for review is reviewed whatever the edit mode, for
// the review heading: " (reason)", or empty.
export function review_note(
	change: Pick<FileChange, 'outside' | 'reason'>,
) {
	if (change.reason) return ` (${change.reason})`;

	return change.outside ? ` (${outside_project_note})` : '';
}
