import type { Conversation, ReviewItem } from '@svarness/core';
import {
	agent_ended_status_text,
	agent_ended_text,
	no_agents_text,
} from './wording/index.ts';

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
	/** Where that branch landed: the pull request's URL, or what merging said. */
	readonly landed?: string;
	readonly finished: boolean;
	/** Its session has ended: only its saved session is left, and Enter resumes it. */
	readonly ended?: boolean;
	readonly saved_id?: string;
};

/** What both apps need of a team: the team's `Team` has these. */
export type AgentsPort = {
	/** The agents the panel shows, in the order they started. */
	readonly listed: readonly (AgentSource & {
		readonly conversation?: Conversation;
	})[];
	/** The review of the branch an agent left, while the user has not decided. */
	branch_review(name: string): ReviewItem | undefined;
	agent(
		name: string,
	):
		| (AgentSource & { readonly conversation?: Conversation })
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
	/** It belongs to a session that has ended; its saved session resumes. */
	ended?: boolean;
	saved_id?: string;
};

export const agent_row = (agent: AgentSource): AgentRow => ({
	name: agent.name,
	status: agent.status,
	detail: agent.tool || agent.landed || agent.latest_status || '',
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

// The saved agent sessions of a coordinator session. Each is a session of
// its own: `id` resumes like any other.
export type AgentArchive = {
	list(
		parent: string,
	): { id: string; name: string; status: string }[];
};

/** An agent of a coordinator session that has ended: a row for its saved session. */
export type EndedAgent = AgentSource & {
	readonly ended: true;
	hide?(): boolean;
};

/** The ended agent for a saved session; its status is `ended`. */
export const ended_agent = (name: string): EndedAgent => ({
	name,
	status: agent_ended_status_text,
	finished: true,
	ended: true,
});

/**
 * The team's port with a resumed session's ended agents after the live
 * ones. A live agent of the same name hides an ended one. Ended agents
 * take no message and no stop (resume their session instead), and stay
 * when the user sends a message.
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
