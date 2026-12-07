// How a shell command is shown in the terminal and the browser twin.
import type {
	ChangeStatus,
	CommandRun,
	FileChange,
} from '@svarness/core';
import { seconds } from './format';

export type CommandTone = 'success' | 'warning' | 'danger' | 'muted';

// The heading word: what happened to the command.
export function command_label(run: CommandRun) {
	switch (run.status) {
		case 'pending':
			return 'Awaiting review';
		case 'running':
			return 'Running';
		case 'declined':
			return 'Declined';
		case 'blocked':
			return 'Blocked by a rule';
		case 'timed_out':
			return 'Timed out';
		case 'stopped':
			return 'Stopped';
		case 'failed':
			return 'Could not start';
		default:
			return run.exit_code === 0 ? 'Ran' : 'Failed';
	}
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

// The heading word of a file change.
export const change_labels: Record<ChangeStatus, string> = {
	pending: 'Awaiting review',
	applying: 'Writing',
	applied: 'Edited',
	declined: 'Declined',
	blocked: 'Blocked by a rule',
	stale: 'Changed on disk, not written',
	failed: 'Failed',
	reverted: 'Reverted',
};

export const change_label = (
	status: ChangeStatus,
	created: boolean,
) =>
	status === 'applied' && created ? 'Created' : change_labels[status];

// "exit 0 · 1.2s", or less while it is still going.
export function command_detail(run: CommandRun) {
	const parts: string[] = [];

	if (run.exit_code !== undefined && run.exit_code !== null)
		parts.push(`exit ${run.exit_code}`);

	if (run.started_at !== undefined && run.ended_at !== undefined)
		parts.push(seconds(run.ended_at - run.started_at));

	return parts.join(' · ');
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

	return change.outside
		? ' (outside the project, always reviewed)'
		: '';
}
