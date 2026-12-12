import type { AgentRow } from '../agents.ts';

export const agents_title_text = 'Agents';
export const untitled_session_text = 'Untitled session';

export const no_agents_text =
	'No agents yet. The model starts them with agent_spawn.';

export const agent_back_hint_text = 'Esc cancel';
export const agent_parent_text = 'Back to parent session';

export const agent_parent_hint_text = `Enter return to parent · ${agent_back_hint_text}`;

export const agent_select_hint_text = (finished: boolean) =>
	'↑↓ choose · Enter open · ' +
	(finished ? '' : 'x stop · ') +
	agent_back_hint_text;

export const agent_select_ended_hint_text = `↑↓ choose · Enter resume · h hide · ${agent_back_hint_text}`;

export const agent_view_hint_text =
	'Enter sends to the agent · Esc agents';

export const agent_ended_status_text = 'ended';
export const needs_input_text = 'needs input';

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

export const agent_unknown_text = (name: string) =>
	`There is no agent named ${name}.`;

export const agent_finished_text = (name: string, status: string) =>
	`Agent ${name} is ${status}; it cannot be messaged.`;

export const agent_ended_text = (name: string) =>
	`Agent ${name} ended with its session; resume its session to continue it.`;

export const agents_usage_text = 'Usage: /agents [name]';

export const coordinator_only_text =
	'Use /agents to return to the parent session first.';
