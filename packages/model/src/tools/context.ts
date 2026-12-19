import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import {
	max_output_chars,
	type ContextStore,
} from '@svarness/domain';
import * as v from 'valibot';
import { invalid_args, tool_result } from './result.ts';

const id_limit = 128;
const query_limit = 1024;
const search_results = 8;

const chunk_index = v.optional(
	v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
);

export const context_tools: Tool[] = [
	{
		name: 'context_search',
		description:
			'Search tool output stored as context sources in this session. Returns matching chunks with source id, chunk number, title and a snippet.',
		parameters: {
			type: 'object',
			properties: {
				query: {
					type: 'string',
					description: `Words to search for, at most ${query_limit} characters.`,
				},
			},
			required: ['query'],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
	{
		name: 'context_get',
		description:
			'Read chunks of a stored context source by id. Chunks are numbered from 0; from and to are inclusive and optional.',
		parameters: {
			type: 'object',
			properties: {
				id: { type: 'string', description: 'Context source id.' },
				from: {
					type: 'integer',
					description: 'First chunk, from 0.',
				},
				to: {
					type: 'integer',
					description: 'Last chunk, inclusive.',
				},
			},
			required: ['id'],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

export function run_context(
	call: ToolCall,
	context: ContextStore,
	on_tool?: (name: string) => void,
) {
	const args = call.arguments;

	if (call.argumentsError !== undefined || !args)
		return invalid_args(call);
	const keys = Object.keys(args);

	try {
		if (call.name === 'context_search') {
			const query = args.query;

			if (
				keys.length !== 1 ||
				!v.is(v.string(), query) ||
				!query.trim() ||
				query.length > query_limit ||
				query.includes('\0')
			)
				return invalid_args(
					call,
					'expected one non-empty, bounded query string',
				);
			on_tool?.(call.name);

			return tool_result(
				call,
				search_output(context.search(query, search_results)),
			);
		}

		const { id, from, to } = args;

		if (
			!keys.every((k) => k === 'id' || k === 'from' || k === 'to') ||
			!v.is(v.string(), id) ||
			!id.trim() ||
			id.length > id_limit ||
			id.includes('\0') ||
			!v.is(chunk_index, from) ||
			!v.is(chunk_index, to)
		)
			return invalid_args(
				call,
				'expected id string and optional non-negative integers from and to',
			);
		on_tool?.(call.name);

		return tool_result(call, chunk_output(context.get(id, from, to)));
	} catch {
		return tool_result(call, `${call.name} failed.`, true);
	}
}

function search_output(hits: ReturnType<ContextStore['search']>) {
	if (!hits.length) return 'No matches.';

	const lines = hits.map(
		(h) =>
			`${h.id} chunk ${h.ordinal} (${h.title}): ${h.snippet.replace(/\s+/g, ' ')}`,
	);

	const out: string[] = [];
	let used = 0;

	for (const line of lines) {
		if (used + line.length + 1 > max_output_chars) break;
		out.push(line);
		used += line.length + 1;
	}

	return out.join('\n');
}

function chunk_output(chunks: ReturnType<ContextStore['get']>) {
	if (!chunks.length) return 'No such source or chunks.';

	const limit = max_output_chars - 200;
	let used = 0;
	const shown: string[] = [];

	for (const chunk of chunks) {
		const block = `--- chunk ${chunk.ordinal}: ${chunk.title}\n${chunk.content}\n`;

		if (used + block.length > limit) {
			if (shown.length) break;
			shown.push(block.slice(0, limit));
			break;
		}

		shown.push(block);
		used += block.length;
	}

	const remaining = chunks.length - shown.length;

	if (remaining > 0)
		shown.push(
			`[${remaining} more chunks remain; continue with from=${chunks[shown.length].ordinal}]`,
		);

	return shown.join('');
}
