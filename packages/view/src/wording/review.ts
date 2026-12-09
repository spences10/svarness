// The words around a change or command waiting for review.

export const review_because_text = 'Review because:';

// The heading of a review for an extension tool's call.
export const review_tool_title = 'Call tool';

export const outside_project_note =
	'outside the project · F2 → Approvals';

// The label above a review that waits for an agent.
export const review_agent_label = (name: string) => `Agent ${name}`;

// How many more changes and commands wait behind the one shown.
export const review_more_waiting = (count: number) =>
	`${count} more waiting`;

// The label line of a review: the agent it waits for and the others behind it.
export const review_label = (
	agent: string | undefined,
	more: number,
) =>
	[
		agent === undefined ? '' : review_agent_label(agent),
		more > 0 ? review_more_waiting(more) : '',
	]
		.filter(Boolean)
		.join(' · ');

// A branch an agent left, waiting to be merged, kept or discarded.
export const branch_review_title = (branch: string) =>
	`Review branch ${branch}`;

export const branch_commits_text = (commits: number) =>
	`${commits} commit${commits === 1 ? '' : 's'}`;

// Said under the title: where Merge goes and what the other two do.
export const branch_review_help_text =
	"Merge brings it into the checkout's current branch. Keep leaves the branch. Discard deletes it. F2 → Approvals controls future prompts.";

export const branch_loading_text = 'Reading the diff…';

export const branch_busy_text = 'Working…';

export const branch_no_diff_text =
	'The branch has no changes to show.';

// The key hint under a branch review. In an agent's view Esc goes back.
export const branch_review_hint = (agent_view: boolean) =>
	`Enter merge · K keep · D discard · Esc ${agent_view ? 'back' : 'keep'}`;
