import {
	agent_completions,
	agents_usage_text,
	type AgentRow,
} from '@svarness/presentation';
import type { Choice } from '../commands/commands.ts';

// /agents opens the picker; a name goes straight to that conversation.
export function agent_argument(args: string) {
	const name = args.trim();

	if (/\s/.test(name)) throw new Error(agents_usage_text);

	return name || undefined;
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
