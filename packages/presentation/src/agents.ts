import type { Conversation } from '@svarness/core';
import type { AgentStatus } from '@svarness/domain';

export const agents_title_text = 'Agents';
export const untitled_session_text = 'Untitled session';

export const no_agents_text =
	'No agents yet. The model starts them with agent_spawn.';

export const agent_parent_text = 'Back to parent session';

export const agent_view_hint_text =
	'Enter sends to the agent · Esc agents';

export const agents_usage_text = 'Usage: /agents [name]';

export const agent_unknown_text = (name: string) =>
	`There is no agent named ${name}.`;

export const agent_finished_text = (name: string, status: string) =>
	`Agent ${name} is ${status}; it cannot be messaged.`;

export const agent_ended_text = (name: string) =>
	`Agent ${name} ended with its session; resume its session to continue it.`;

export const agent_ended_status_text = 'ended';
const needs_input_text = 'needs input';

// The fields the agent picker reads from a team member.
export type AgentSource = {
	readonly name: string;
	readonly status: AgentStatus | typeof agent_ended_status_text;
	/** The workspace tool it is running, if any. */
	readonly tool?: string;
	/** What it last posted as its status. */
	readonly latest_status?: string;
	/** The branch of its own checkout, if it has one. */
	readonly branch?: string;
	/** Where that branch landed: the pull request's URL, or what merging said. */
	readonly landed?: string;
	readonly branch_state?: { phase: string };
	readonly finished: boolean;
	/** Its session has ended: only its saved session is left, and Enter resumes it. */
	readonly ended?: boolean;
	readonly saved_id?: string;
};

/** The team operations used by the terminal. */
export type AgentsPort = {
	/** The agents the panel shows, in the order they started. */
	readonly listed: readonly (AgentSource & {
		readonly conversation?: Conversation;
	})[];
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
	status:
		agent.tool === 'ask_user' ||
		agent.branch_state?.phase === 'asking'
			? needs_input_text
			: agent.status,
	detail: agent.tool || agent.landed || agent.latest_status || '',
	...(agent.branch && { branch: agent.branch }),
	finished: agent.finished,
	...(agent.ended && { ended: true }),
	...(agent.saved_id && { saved_id: agent.saved_id }),
});

export const agent_rows = (
	agents: readonly AgentSource[],
): AgentRow[] =>
	agents
		.map(agent_row)
		.sort(
			(a, b) =>
				Number(b.status === needs_input_text) -
				Number(a.status === needs_input_text),
		);

/** A short tally beside the command; an empty team takes no space. */
export function agents_status_text(rows: readonly AgentRow[]) {
	if (!rows.length) return '';
	const counts = new Map<string, number>();

	for (const row of rows)
		counts.set(row.status, (counts.get(row.status) ?? 0) + 1);

	const totals = Array.from(
		counts,
		([status, count]) => count + ' ' + status,
	);

	return 'Agents: ' + totals.join(' · ') + ' · /agents';
}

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
	): { id: string; name: string; status: AgentSource['status'] }[];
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
