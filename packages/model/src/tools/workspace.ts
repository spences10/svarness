import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import { ToolFailure } from '@svarness/core';
import {
	list_entries,
	max_output_chars,
	read_page_bytes,
	read_page_lines,
	type ContextStore,
	type JsonObject,
	type ReadOptions,
	type ReplyInput,
	type WorkspaceTools,
} from '@svarness/domain';
import { image_mime } from '@svarness/rules';
import {
	bounded_result,
	invalid_args,
	tool_error,
	tool_result,
} from './result.ts';

const id_limit = 128;
const query_limit = 1024;
const search_results = 8;

export function define_tool(
	name: 'read' | 'list' | 'codemode' | 'edit_file' | 'write_file',
	description: string,
	properties: JsonObject,
	required: string[] = [],
): Tool {
	return {
		name,
		description,
		parameters: {
			type: 'object',
			properties,
			required,
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	};
}

export const path_field = {
	type: 'string',
	description:
		'Path relative to the workspace, absolute, or starting with ~/.',
};

const page_field = (description: string) => ({
	type: 'integer',
	minimum: 1,
	description,
});

const file_tools = [
	define_tool(
		'read',
		`Read a UTF-8 file or image. Text pages contain up to ${read_page_lines} lines or ${read_page_bytes / 1024} KiB. Continue with offset for more.`,
		{
			path: path_field,
			offset: page_field('First line, starting at 1.'),
			limit: page_field('Maximum number of lines.'),
		},
		['path'],
	),
	define_tool(
		'list',
		`List directory entries, including dotfiles, up to ${read_page_bytes / 1024} KiB. Defaults to the workspace root (.).`,
		{
			path: path_field,
			limit: page_field(
				`Maximum number of entries (default ${list_entries}).`,
			),
		},
	),
];

export function workspace_tools(extensions = false) {
	const extra = extensions
		? ' Call extension tools with await tools[name](args).'
		: '';

	return [
		...file_tools,
		define_tool(
			'codemode',
			`Run a JavaScript async function body. await tools.read({path:'README.md'}) returns the file text; await tools.list({path:'.'}) returns one string with an entry per line, not an array.${extra} ALL_TOOLS lists every script tool and await describeTool(name) shows its arguments. Use return or text(value) for output. Available local tools can include edit_file, write_file and run_command. Tools may have side effects. Calls resolve to result text and reject on a tool error.`,
			{
				code: {
					type: 'string',
					description: 'Non-empty JavaScript function body.',
				},
			},
			['code'],
		),
	];
}

export function workspace_input(
	call: ToolCall,
	field: 'code' | 'path',
) {
	const args = call.arguments;

	if (
		call.argumentsError !== undefined ||
		!args ||
		typeof args !== 'object' ||
		Array.isArray(args)
	)
		return;

	for (const [key, value] of Object.entries(args)) {
		if (key === field) continue;

		if (
			field === 'code' ||
			(key !== 'limit' && !(call.name === 'read' && key === 'offset'))
		)
			return;

		if (
			typeof value !== 'number' ||
			!Number.isSafeInteger(value) ||
			value < 1
		)
			return;
	}

	if (!Object.hasOwn(args, field))
		return call.name === 'list' ? '.' : undefined;
	const input = args[field];

	if (
		typeof input === 'string' &&
		input.trim() &&
		!input.includes('\0')
	)
		return input;
}

export async function run_tool(
	tools: WorkspaceTools,
	call: ToolCall,
	signal: AbortSignal,
	on_tool?: (name: string) => void,
	context?: ContextStore,
	script?: Pick<ReplyInput, 'extra_tools' | 'trace_script'>,
) {
	const { name } = call;

	if (name !== 'read' && name !== 'list' && name !== 'codemode')
		return tool_result(call, 'Unknown workspace tool.', true);
	const field = name === 'codemode' ? 'code' : 'path';
	const input = workspace_input(call, field);

	if (!input) {
		return tool_result(
			call,
			`Invalid ${name} arguments. Use a non-empty ${field} string${name === 'codemode' ? '' : ' and positive integer paging fields'}.`,
			true,
		);
	}

	on_tool?.(name);
	signal.throwIfAborted();

	try {
		if (name === 'read' && tools.read_image) {
			const image = await tools.read_image(input, signal, image_mime);
			signal.throwIfAborted();

			if (image)
				return tool_result(
					call,
					`Read image file [${image.mime}]`,
					false,
					[image],
				);
		}

		const { offset, limit } = call.arguments as ReadOptions;

		const output = await (name === 'codemode'
			? tools.codemode(
					input,
					signal,
					script?.extra_tools,
					script?.trace_script?.(call.id),
				)
			: tools[name](input, signal, { offset, limit }));

		signal.throwIfAborted();

		if (typeof output !== 'string')
			return tool_result(call, 'Invalid tool output.', true);

		return name === 'codemode'
			? bounded_result(call, { text: output }, name, context)
			: tool_result(call, output);
	} catch (error) {
		signal.throwIfAborted();

		if (error instanceof ToolFailure && error.message)
			return tool_error(call, error);

		return tool_result(
			call,
			name === 'codemode'
				? 'Codemode failed. Check the snippet.'
				: `${name} failed. Check the path.`,
			true,
		);
	}
}

export const context_tools: Tool[] = [
	{
		name: 'context_search',
		description:
			'Search tool output stored as context sources in this session. Returns matching chunks with source id, chunk number, title and a snippet.',
		parameters: string_fields({
			query: `Words to search for, at most ${query_limit} characters.`,
		}),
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
				typeof query !== 'string' ||
				!query.trim() ||
				query.length > query_limit ||
				query.includes('\0')
			)
				return invalid_args(
					call,
					'expected one non-empty, bounded query string',
				);
			on_tool?.(call.name);
			const hits = context.search(query, search_results);

			if (!hits.length) return tool_result(call, 'No matches.');

			return tool_result(
				call,
				bounded(
					hits.map(
						(h) =>
							`${h.id} chunk ${h.ordinal} (${h.title}): ${h.snippet.replace(/\s+/g, ' ')}`,
					),
				),
			);
		}

		const { id, from, to } = args;

		const int = (v: unknown) =>
			v === undefined ||
			(Number.isSafeInteger(v) && (v as number) >= 0);

		if (
			!keys.every((k) => k === 'id' || k === 'from' || k === 'to') ||
			typeof id !== 'string' ||
			!id.trim() ||
			id.length > id_limit ||
			id.includes('\0') ||
			!int(from) ||
			!int(to)
		)
			return invalid_args(
				call,
				'expected id string and optional non-negative integers from and to',
			);
		on_tool?.(call.name);

		const chunks = context.get(
			id,
			from as number | undefined,
			to as number | undefined,
		);

		if (!chunks.length)
			return tool_result(call, 'No such source or chunks.');
		let used = 0;
		const shown: string[] = [];

		for (const chunk of chunks) {
			const block = `--- chunk ${chunk.ordinal}: ${chunk.title}\n${chunk.content}\n`;

			if (used + block.length > max_output_chars - 200) {
				if (shown.length) break;
				shown.push(block.slice(0, max_output_chars - 200));
				used = max_output_chars;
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

		return tool_result(call, shown.join(''));
	} catch {
		return tool_result(call, `${call.name} failed.`, true);
	}
}

function bounded(lines: string[]) {
	const out: string[] = [];
	let used = 0;

	for (const line of lines) {
		if (used + line.length + 1 > max_output_chars) break;
		out.push(line);
		used += line.length + 1;
	}

	return out.join('\n');
}

function string_fields(
	fields: Record<string, string>,
): Tool['parameters'] {
	return {
		type: 'object',
		properties: Object.fromEntries(
			Object.entries(fields).map(([name, description]) => [
				name,
				{ type: 'string', description },
			]),
		),
		required: Object.keys(fields),
		additionalProperties: false,
	};
}
