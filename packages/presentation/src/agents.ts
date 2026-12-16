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

export type AgentSource = {
	readonly name: string;
	readonly status: AgentStatus | typeof agent_ended_status_text;
	readonly tool?: string;
	readonly latest_status?: string;
	readonly branch?: string;
	readonly landed?: string;
	readonly branch_state?: { phase: string };
	readonly finished: boolean;
	readonly ended?: boolean;
	readonly saved_id?: string;
};

export type AgentsPort = {
	readonly listed: readonly (AgentSource & {
		readonly conversation?: Conversation;
	})[];
	agent(
		name: string,
	):
		| (AgentSource & { readonly conversation?: Conversation })
		| undefined;
	send(name: string, text: string): void;
	stop(name: string): void;
	hide?(saved_id: string): boolean;
	user_sent(): void;
};

export type AgentRow = {
	name: string;
	status: string;
	detail: string;
	branch?: string;
	finished: boolean;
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

export const agent_completions = (
	rows: readonly AgentRow[],
	query: string,
) =>
	rows.filter((row) =>
		row.name.toLowerCase().startsWith(query.trim().toLowerCase()),
	);

export type AgentArchive = {
	list(
		parent: string,
	): { id: string; name: string; status: AgentSource['status'] }[];
};

export type EndedAgent = AgentSource & {
	readonly ended: true;
	hide?(): boolean;
};

export const ended_agent = (name: string): EndedAgent => ({
	name,
	status: agent_ended_status_text,
	finished: true,
	ended: true,
});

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
