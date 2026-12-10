// How a shell command or a file change is worded in both apps.
import type { ChangeStatus } from '@svarness/core';

// The heading word of a command, by its status. Pending, declined and
// blocked are only in sessions saved while commands were reviewed.
export const command_status_labels = {
	pending: 'Awaiting review',
	running: 'Running',
	declined: 'Declined',
	blocked: 'Blocked by a rule',
	timed_out: 'Timed out',
	stopped: 'Stopped',
	failed: 'Could not start',
} as const;

export const command_ran_label = 'Ran';

export const command_failed_label = 'Failed';

// The fold over a command's output: "Output (8 lines)", or "Output
// (live)" while it runs.
export const output_label = 'Output';

export const output_live_text = 'live';

export const output_line_nouns = {
	one: 'line',
	other: 'lines',
} as const;

// The heading word of a file change. Pending, declined and blocked are
// only in sessions saved while changes were reviewed.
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

export const created_label = 'Created';

export const diff_not_saved_text = 'diff not saved';
