import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { RecallHit, RecallPort } from '@svarness/core';
import * as v from 'valibot';
import { tool_result } from './workspace-tools.ts';

export const recall_tool_name = 'search_sessions';

const query_limit = 256;
const result_limit = 8;

const args_schema = v.strictObject({
	query: v.pipe(
		v.string(),
		v.trim(),
		v.minLength(1),
		v.maxLength(query_limit),
		v.check((q) => !q.includes('\0')),
	),
});

export const recall_tools: Tool[] = [
	{
		name: recall_tool_name,
		description:
			"Search the user's earlier sessions in this workspace for a decision, fix or explanation, before working it out again. Every word must appear in the same message. Returns matching excerpts with session title, date and turn. The current session is not searched.",
		parameters: {
			type: 'object',
			properties: {
				query: {
					type: 'string',
					description: `Words to find, at most ${query_limit} characters.`,
				},
			},
			required: ['query'],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

// One hit as the model reads it: where it is, then the excerpt.
export function recall_line(hit: RecallHit) {
	const date = new Date(hit.updated).toISOString().slice(0, 10);
	const who = hit.role === 'user' ? 'user' : 'assistant';

	const session = hit.agent
		? `${hit.title} (agent ${hit.agent})`
		: hit.title;

	return `${session} · ${date} · turn ${hit.turn + 1} · ${who}: ${hit.excerpt.replace(/\s+/g, ' ')}`;
}

export function run_recall(
	call: ToolCall,
	recall: RecallPort,
	on_tool?: (name: string) => void,
) {
	const parsed = v.safeParse(args_schema, call.arguments);

	if (call.argumentsError !== undefined || !parsed.success)
		return tool_result(
			call,
			`Invalid ${recall_tool_name} arguments: expected one non-empty query string of at most ${query_limit} characters.`,
			true,
		);
	const { query } = parsed.output;
	on_tool?.(call.name);

	try {
		const hits = recall.search(query, result_limit);

		return tool_result(
			call,
			hits.length
				? hits.map(recall_line).join('\n')
				: 'No matches in earlier sessions.',
			false,
		);
	} catch {
		return tool_result(
			call,
			'Could not search earlier sessions.',
			true,
		);
	}
}
