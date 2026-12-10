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
