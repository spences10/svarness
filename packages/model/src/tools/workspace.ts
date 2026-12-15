import type {
	ImageContent,
	Tool,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import { ToolFailure } from '@svarness/core';
import {
	max_output_chars,
	max_script_chars,
	write_bytes,
	type ChangeRequest,
	type ContextStore,
	type ReplyInput,
	type WorkspaceTools,
} from '@svarness/domain';

const path_limit = 4096;
const file_limit = `The resulting file must be UTF-8 text of at most ${write_bytes} bytes.`;
const preview_limit = 2048;
const id_limit = 128;
const query_limit = 1024;
const search_results = 8;

function define_tool(
	name: keyof WorkspaceTools,
	description: string,
	field: 'path' | 'code',
	limit: number,
): Tool {
	return {
		name,
		description,
		parameters: {
			type: 'object',
			properties: {
				[field]: {
					type: 'string',
					description: `Non-empty ${field}, at most ${limit} characters.`,
				},
			},
			required: [field],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	};
}

const file_tools = [
	define_tool(
		'read',
		'Read a UTF-8 file. The path is relative to the workspace, absolute, or starts with ~/.',
		'path',
		path_limit,
	),
	define_tool(
		'list',
		'List entries of a directory: relative to the workspace (. is the root), absolute, or starting with ~/.',
		'path',
		path_limit,
	),
];

export function workspace_tools(extensions = false) {
	const extra = extensions
		? ' Call extension tools with await tools[name](args). They resolve to the result text and reject with it on a tool error. Waiting on them does not count against script time. They can have side effects.'
		: '';

	return [
		...file_tools,
		define_tool(
			'codemode',
			`Run a JavaScript async function body. await tools.read({path:'README.md'}) returns the file text; await tools.list({path:'.'}) returns one string with an entry per line, not an array.${extra} ALL_TOOLS lists every script tool and await describeTool(name) shows its arguments. Use return or text(value) for output. At most 16 tool calls and 2 seconds of script time per run. The script has no shell, network or file writes of its own. A failed run returns the error message.`,
			'code',
			max_script_chars,
		),
	];
}

export function tool_result(
	call: ToolCall,
	text: string,
	is_error: boolean,
	images: readonly ImageContent[] = [],
): ToolResultMessage {
	return {
		role: 'toolResult',
		toolCallId: call.id,
		toolName: call.name,
		content: [
			...(text || !images.length
				? [{ type: 'text' as const, text }]
				: []),
			...images,
		],
		isError: is_error,
		timestamp: Date.now(),
	};
}

// Execution and the activity row use the same validated argument.
export function workspace_input(
	call: ToolCall,
	field: 'code' | 'path',
) {
	const args = call.arguments;
	const input = args?.[field];

	if (
		call.argumentsError !== undefined ||
		!args ||
		!Object.hasOwn(args, field) ||
		Object.keys(args).length !== 1 ||
		typeof input !== 'string' ||
		!input.trim() ||
		input.length >
			(field === 'code' ? max_script_chars : path_limit) ||
		input.includes('\0')
	)
		return;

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
			`Invalid ${name} arguments: expected one non-empty, bounded ${field} string.`,
			true,
		);
	}

	on_tool?.(name);
	signal.throwIfAborted();

	try {
		const output = await (name === 'codemode'
			? tools.codemode(
					input,
					signal,
					script?.extra_tools,
					script?.trace_script?.(call.id),
				)
			: tools[name](input, signal));

		signal.throwIfAborted();

		if (typeof output !== 'string')
			return tool_result(
				call,
				'Tool output invalid or too large.',
				true,
			);

		return bounded_result(
			call,
			{ text: output, is_error: false },
			name === 'codemode' ? 'codemode' : `${name} ${input}`,
			context,
		);
	} catch (error) {
		signal.throwIfAborted();

		// A ToolFailure is written for the model. Any other exception can contain
		// source text, environment details and stacks: return none of them.
		if (error instanceof ToolFailure && error.message)
			return tool_result(call, error.message.slice(0, 500), true);

		return tool_result(
			call,
			name === 'codemode'
				? 'Codemode failed. Check the snippet and tool limits.'
				: `${name} failed. Check the path and tool limits.`,
			true,
		);
	}
}

// A result the model can take: the output itself when it fits, otherwise a
// receipt for the context sidecar with a preview. Without a sidecar,
// oversized output is an error.
export function bounded_result(
	call: ToolCall,
	output: { text: string; is_error: boolean },
	summary: string,
	context?: ContextStore,
) {
	const { text, is_error } = output;

	if (text.length <= max_output_chars)
		return tool_result(call, text, is_error);

	if (!context)
		return tool_result(
			call,
			'Tool output invalid or too large.',
			true,
		);
	const title = summary.slice(0, 200);

	const { id, bytes, lines, chunks } = context.capture({
		tool: call.name,
		summary: title,
		text,
	});

	return tool_result(
		call,
		`Output of ${title} was ${bytes} bytes (${lines} lines), stored as context source ${id} in ${chunks} chunks. Use context_search or context_get to retrieve parts.\n\nPreview:\n${text.slice(0, preview_limit)}`,
		is_error,
	);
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

	const invalid = (what: string) =>
		tool_result(
			call,
			`Invalid ${call.name} arguments: ${what}.`,
			true,
		);

	if (call.argumentsError !== undefined || !args)
		return invalid('expected an object');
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
				return invalid(
					'expected one non-empty, bounded query string',
				);
			on_tool?.(call.name);
			const hits = context.search(query, search_results);

			if (!hits.length)
				return tool_result(call, 'No matches.', false);

			return tool_result(
				call,
				bounded(
					hits.map(
						(h) =>
							`${h.id} chunk ${h.ordinal} (${h.title}): ${h.snippet.replace(/\s+/g, ' ')}`,
					),
				),
				false,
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
			return invalid(
				'expected id string and optional non-negative integers from and to',
			);
		on_tool?.(call.name);

		const chunks = context.get(
			id,
			from as number | undefined,
			to as number | undefined,
		);

		if (!chunks.length)
			return tool_result(call, 'No such source or chunks.', false);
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

		return tool_result(call, shown.join(''), false);
	} catch {
		return tool_result(call, `${call.name} failed.`, true);
	}
}

// Join lines, dropping any that would push the result past the limit.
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

export const change_tool_names = ['edit_file', 'write_file'];

export const change_tools: Tool[] = [
	{
		name: 'edit_file',
		description: `Replace one exact, unique occurrence of old_text in an existing file with new_text. ${file_limit}`,
		parameters: string_fields({
			path: 'File path, relative to the workspace or absolute.',
			old_text:
				'Exact text currently in the file, with enough context to be unique.',
			new_text: 'Replacement text.',
		}),
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
	{
		name: 'write_file',
		description: `Create a file, or replace an existing file with complete new contents. Missing parent folders are created. ${file_limit}`,
		parameters: string_fields({
			path: 'File path, relative to the workspace or absolute.',
			contents: 'Complete file contents, not a diff.',
		}),
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

export function change_request(
	call: ToolCall,
): ChangeRequest | undefined {
	const args = call.arguments;

	if (call.argumentsError !== undefined || !args) return;

	const fields =
		call.name === 'edit_file'
			? ['path', 'old_text', 'new_text']
			: ['path', 'contents'];

	const values: Record<string, string> = {};

	if (Object.keys(args).length !== fields.length) return;

	for (const field of fields) {
		const value = args[field];

		if (
			typeof value !== 'string' ||
			Buffer.byteLength(value) > write_bytes
		)
			return;
		values[field] = value;
	}

	if (!values.path.trim() || values.path.length > path_limit) return;

	return call.name === 'edit_file'
		? {
				path: values.path,
				old_text: values.old_text,
				new_text: values.new_text,
			}
		: { path: values.path, contents: values.contents };
}

export async function run_change(
	call: ToolCall,
	on_change: (request: ChangeRequest) => Promise<string>,
	on_tool?: (name: string) => void,
) {
	const request = change_request(call);

	if (!request)
		return tool_result(
			call,
			`Invalid ${call.name} arguments: expected only bounded string fields.`,
			true,
		);
	on_tool?.(call.name);
	const outcome = await on_change(request);

	return tool_result(
		call,
		outcome,
		!/^(Created|Updated) /.test(outcome),
	);
}
