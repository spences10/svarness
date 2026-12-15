import type {
	ChangeStatus,
	CommandRun,
	FileChange,
} from '@svarness/domain';
import { duration_text, line_noun, seconds } from './format.ts';

// Only sessions saved while commands and edits were reviewed use these.
const review_labels = {
	pending: 'Awaiting review',
	declined: 'Declined',
	blocked: 'Blocked by a rule',
} as const;

const command_status_labels = {
	...review_labels,
	running: 'Running',
	timed_out: 'Timed out',
	stopped: 'Stopped',
	failed: 'Could not start',
} as const;

const change_labels: Record<ChangeStatus, string> = {
	...review_labels,
	applying: 'Writing',
	applied: 'Edited',
	stale: 'Changed on disk, not written',
	failed: 'Failed',
	reverted: 'Reverted',
};

export const diff_not_saved_text = 'diff not saved';

export type CommandTone = 'success' | 'warning' | 'danger' | 'muted';

// The heading word: what happened to the command.
export function command_label(run: CommandRun) {
	if (run.status === 'done')
		return run.exit_code === 0 ? 'Ran' : 'Failed';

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
	status === 'applied' && created ? 'Created' : change_labels[status];

// The command as a line: after a prompt, or a tool call's name and
// arguments as they are.
export const command_line = (run: CommandRun, text = run.command) =>
	run.tool ? text : `${run.bang ?? '$'} ${text}`;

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

	if (run.started_at !== undefined && run.ended_at !== undefined) {
		const elapsed = run.ended_at - run.started_at;
		parts.push(run.tool ? duration_text(elapsed) : seconds(elapsed));
	}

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

// How many lines the output has, not counting a closing newline.
export function output_line_count(output: string) {
	return output ? output.replace(/\n$/, '').split('\n').length : 0;
}

// The fold's label: "Output (12 lines)", or "Output (live)" while it
// runs.
export function output_summary(
	run: Pick<CommandRun, 'output' | 'status'>,
) {
	if (run.status === 'running') return 'Output (live)';
	const count = output_line_count(run.output);

	return `Output (${count} ${line_noun(count)})`;
}

// A command on one line: a multi-line one has its breaks turned into
// spaces.
export const command_one_line = (command: string) =>
	command.replace(/\s*\n\s*/g, ' ');

// The text cut to `room` characters with an ellipsis.
export const cut_to = (text: string, room: number) =>
	text.length <= room ? text : `${text.slice(0, room - 1)}…`;

// A closed card leaves room for the status and exit details.
export function fit_command(run: CommandRun, room?: number) {
	const line = command_one_line(run.command);

	if (room === undefined) return command_line(run, line);
	const detail = command_detail(run);

	const used =
		command_label(run).length +
		1 +
		command_line(run, '').length +
		(detail ? detail.length + 1 : 0);

	return command_line(run, cut_to(line, Math.max(1, room - used)));
}

// A failed command is open so its error is in view.
export const opens_failed = (run: CommandRun) =>
	command_tone(run) === 'danger';

// The last `count` lines of the output, and how many came before them.
export function output_tail(output: string, count: number) {
	const lines = output.replace(/\n$/, '').split('\n');

	if (!output) return { lines: [], hidden: 0 };
	const shown = count > 0 ? lines.slice(-count) : lines;

	return { lines: shown, hidden: lines.length - shown.length };
}
