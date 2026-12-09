import type {
	ChatMessage,
	Conversation,
	ReviewItem,
} from '@svarness/core';
import {
	agent_ended_text,
	agent_ended_status_text,
	no_agents_text,
} from './wording';

// What both screens read of an agent: the team's Agent has these.
export type AgentSource = {
	readonly name: string;
	readonly status: string;
	/** The workspace tool it is running, if any. */
	readonly tool?: string;
	/** What it last posted as its status. */
	readonly latest_status?: string;
	/** The branch of its own checkout, if it has one. */
	readonly branch?: string;
	readonly finished: boolean;
	/** Its session has ended: only its saved transcript is left, read-only. */
	readonly ended?: boolean;
	readonly saved_id?: string;
};

/** What both apps need of a team: the team's `Team` has these. */
export type AgentsPort = {
	/** The agents the panel shows, in the order they started. */
	readonly listed: readonly (AgentSource & {
		readonly conversation: Conversation;
	})[];
	/** The review of the branch an agent left, while the user has not decided. */
	branch_review(name: string): ReviewItem | undefined;
	agent(
		name: string,
	):
		| (AgentSource & { readonly conversation: Conversation })
		| undefined;
	/** A running agent gets it as steering; an idle one starts a turn. */
	send(name: string, text: string): void;
	stop(name: string): void;
	hide?(saved_id: string): boolean;
	/** The user sent a message: finished agents leave the panel. */
	user_sent(): void;
};

/** One line of the panel. */
export type AgentRow = {
	name: string;
	status: string;
	/** The current tool, else the latest status post; empty when neither. */
	detail: string;
	branch?: string;
	finished: boolean;
	/** Read-only: it belongs to a session that has ended. */
	ended?: boolean;
	saved_id?: string;
};

export const agent_row = (agent: AgentSource): AgentRow => ({
	name: agent.name,
	status: agent.status,
	detail: agent.tool || agent.latest_status || '',
	...(agent.branch && { branch: agent.branch }),
	finished: agent.finished,
	...(agent.ended && { ended: true }),
	...(agent.saved_id && { saved_id: agent.saved_id }),
});

export const agent_rows = (
	agents: readonly AgentSource[],
): AgentRow[] => agents.map(agent_row);

/**
 * The row ↑ or ↓ selects. From no selection ↓ takes the first row; ↑ on
 * the first row leaves the panel (undefined); ↓ stops at the last.
 */
export function step_selection(
	count: number,
	selected: number | undefined,
	key: 'up' | 'down',
): number | undefined {
	if (!count) return undefined;

	if (selected === undefined) return key === 'down' ? 0 : undefined;

	const next = selected + (key === 'down' ? 1 : -1);

	return next < 0 ? undefined : Math.min(next, count - 1);
}

/** A selection kept inside the rows left, after the list shrank. */
export const clamp_selection = (
	count: number,
	selected: number | undefined,
) =>
	selected === undefined || !count
		? undefined
		: Math.min(selected, count - 1);

/** One row as text: the /agents list and a screen reader's label. */
export const agent_row_text = (row: AgentRow) =>
	[
		row.name,
		row.status,
		row.detail,
		row.branch && `branch ${row.branch}`,
	]
		.filter(Boolean)
		.join(' · ');

/** The team as /agents lists it. */
export const agents_list_text = (rows: readonly AgentRow[]) =>
	rows.length ? rows.map(agent_row_text).join('\n') : no_agents_text;

/** Agent names that start with what the user typed after /agents. */
export const agent_completions = (
	rows: readonly AgentRow[],
	query: string,
) =>
	rows.filter((row) =>
		row.name.toLowerCase().startsWith(query.trim().toLowerCase()),
	);

// A snapshot read from history. Even when the agent is live, this view cannot send to it.
export type SavedAgentTranscript = {
	name: string;
	status: string;
	messages: readonly ChatMessage[];
};

export type AgentArchive = {
	list(
		parent: string,
	): { id: string; name: string; status: string }[];
	open(parent: string, id: string): SavedAgentTranscript | undefined;
};

/** An agent of a coordinator session that has ended, rebuilt from its saved transcript. */
export type EndedAgent = AgentSource & {
	readonly conversation: Conversation;
	readonly ended: true;
	hide?(): boolean;
};

/** The ended agent for a saved transcript; its status is `ended`. */
export const ended_agent = (
	name: string,
	conversation: Conversation,
): EndedAgent => ({
	name,
	status: agent_ended_status_text,
	finished: true,
	ended: true,
	conversation,
});

/**
 * The team's port with a resumed session's ended agents after the live
 * ones. A live agent of the same name hides an ended one. Ended agents
 * take no message and no stop, and stay when the user sends a message.
 */
export function with_ended(
	team: AgentsPort | undefined,
	ended: () => readonly EndedAgent[],
): AgentsPort {
	const hidden = (agent: EndedAgent) => !!team?.agent(agent.name);
	const shown = () => ended().filter((agent) => !hidden(agent));

	const find = (name: string) =>
		team?.agent(name) ??
		shown().find(
			(agent) => agent.saved_id === name || agent.name === name,
		);

	const refuse = (name: string) => {
		const agent = find(name);

		if (agent?.ended) throw new Error(agent_ended_text(agent.name));
	};

	return {
		get listed() {
			return [...(team?.listed ?? []), ...shown()];
		},
		agent: find,
		hide(saved_id) {
			return (
				shown()
					.find((agent) => agent.saved_id === saved_id)
					?.hide?.() ?? false
			);
		},
		branch_review: (name) => team?.branch_review(name),
		send(name, text) {
			refuse(name);
			team?.send(name, text);
		},
		stop(name) {
			refuse(name);
			team?.stop(name);
		},
		user_sent: () => team?.user_sent(),
	};
}
