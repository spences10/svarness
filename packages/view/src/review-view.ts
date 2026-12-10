import type {
	BranchReview,
	CommandRun,
	FileChange,
} from '@svarness/core';
import { command_line, review_note } from './command.ts';
import {
	review_because_text,
	review_tool_title,
} from './wording/index.ts';

// What the review screen shows of a change, a command or a branch: one
// shape, so each app has one review component.
export type ReviewView = {
	title: string;
	/** After the title: the path, the folder, or the commits. */
	detail: string;
	/** Lines under the heading: why it is reviewed, what the keys do. */
	notes: string[];
	error?: string;
	/** The command or the diffstat. A change's diff is drawn by the app. */
	body: string;
	approve: string;
	/** Empty when approving all does not apply. */
	approve_all: string;
	decline: string;
	/** Set while it cannot be answered: what is under way. */
	busy: string;
};

const commits_text = (commits: number) =>
	`${commits} commit${commits === 1 ? '' : 's'}`;

export function review_view({
	change,
	run,
	branch,
}: {
	change?: Pick<FileChange, 'path' | 'outside' | 'reason'> & {
		created: boolean;
	};
	run?: CommandRun;
	branch?: BranchReview;
}): ReviewView {
	const view = {
		notes: [],
		body: '',
		approve_all: '',
		decline: 'Decline',
		busy: '',
	};

	if (change)
		return {
			...view,
			title: change.created ? 'Create' : 'Edit',
			detail: `${change.path}${review_note(change)}`,
			approve: 'Apply',
			approve_all: 'Apply all',
		};

	if (run)
		return {
			...view,
			title: run.tool ? review_tool_title : 'Run command',
			detail: run.tool ? '' : `in ${run.cwd}`,
			notes: run.reason
				? [`${review_because_text} ${run.reason}`]
				: [],
			body: command_line(run),
			approve: 'Run',
			approve_all: 'Run all',
		};

	return {
		...view,
		title: `Merge ${branch?.branch}?`,
		detail: commits_text(branch?.commits ?? 0),
		notes: [
			"No pull request could be opened for it. Merge brings it into the checkout's current branch. Not now leaves the branch as it is.",
		],
		error: branch?.error,
		body: branch?.diffstat ?? '',
		approve: 'Merge',
		decline: 'Not now',
		busy: branch?.busy ? 'Merging…' : '',
	};
}
