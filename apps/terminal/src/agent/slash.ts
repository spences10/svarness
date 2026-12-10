import {
	agent_completions,
	agent_opened_text,
	agents_list_text,
	agents_usage_text,
	type AgentRow,
} from '@svarness/view';
import type { AgentNav } from './nav.svelte.ts';
import type { Choice } from '../commands/commands.ts';

// /agents: lists the team; with a name, opens that agent's conversation.
export function agents_command(args: string, nav?: AgentNav) {
	if (!nav) throw new Error('Agents are unavailable.');

	const name = args.trim();

	if (/\s/.test(name)) throw new Error(agents_usage_text);

	if (!name)
		return {
			kind: 'message',
			text: agents_list_text(nav.rows),
		} as const;

	nav.open(name);

	return {
		kind: 'message',
		text: agent_opened_text(name),
	} as const;
}

// Agent names after `/agents `, for Tab. Undefined when there is nothing
// to complete.
export function agent_completion(
	draft: string,
	rows: readonly AgentRow[],
): { query: string; title: string; options: Choice[] } | undefined {
	const match = /^\/agents\s+(\S*)$/.exec(draft);

	if (!match) return undefined;
	const query = match[1];

	const options = agent_completions(rows, query)
		.filter((row) => row.name !== query)
		.map((row) => ({
			id: row.name,
			label: row.name,
			description: [row.status, row.detail]
				.filter(Boolean)
				.join(' · '),
		}));

	return options.length
		? { query, title: '/agents', options }
		: undefined;
}
