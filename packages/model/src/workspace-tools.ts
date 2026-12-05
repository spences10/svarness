import type {
	Tool,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type { ChangeRequest, WorkspaceTools } from '@sth/core';

const path_limit = 4096;
const code_limit = 16_384;
const result_limit = 16_384;
const contents_limit = 262_144;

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

export const workspace_tools = [
	define_tool(
		'read',
		'Read a UTF-8 file by workspace-relative path.',
		'path',
		path_limit,
	),
	define_tool(
		'list',
		'List entries at a workspace-relative directory path. Use . for the root.',
		'path',
		path_limit,
	),
	define_tool(
		'codemode',
		"Run a read-only JavaScript async function body. Use await tools.read({path:'README.md'}) or await tools.list({path:'.'}). Use return or text(value) for output. No shell, network or file writes.",
		'code',
		code_limit,
	),
];

export function tool_result(
	call: ToolCall,
	text: string,
	is_error: boolean,
): ToolResultMessage {
	return {
		role: 'toolResult',
		toolCallId: call.id,
		toolName: call.name,
		content: [{ type: 'text', text }],
		isError: is_error,
		timestamp: Date.now(),
	};
}

export async function run_tool(
	tools: WorkspaceTools,
	call: ToolCall,
	signal: AbortSignal,
	on_tool?: (name: string) => void,
) {
	const { name, arguments: args } = call;
	if (name !== 'read' && name !== 'list' && name !== 'codemode')
		return tool_result(call, 'Unknown workspace tool.', true);
	const field = name === 'codemode' ? 'code' : 'path';
	const input = args?.[field];
	if (
		call.argumentsError !== undefined ||
		!args ||
		!Object.hasOwn(args, field) ||
		Object.keys(args).length !== 1 ||
		typeof input !== 'string' ||
		!input.trim() ||
		input.length > (field === 'code' ? code_limit : path_limit) ||
		input.includes('\0')
	) {
		return tool_result(
			call,
			`Invalid ${name} arguments: expected one non-empty, bounded ${field} string.`,
			true,
		);
	}
	on_tool?.(name);
	signal.throwIfAborted();
	try {
		const output = await tools[name](input, signal);
		signal.throwIfAborted();
		if (typeof output !== 'string' || output.length > result_limit)
			return tool_result(
				call,
				'Tool output invalid or too large.',
				true,
			);
		return tool_result(call, output, false);
	} catch {
		signal.throwIfAborted();
		// Exceptions can contain source text, environment details and stacks. Return none of them.
		return tool_result(
			call,
			name === 'codemode'
				? 'Codemode failed. Check the snippet and tool limits.'
				: `${name} failed. Check the workspace-relative path and tool limits.`,
			true,
		);
	}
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

export const change_tools: Tool[] = [
	{
		name: 'edit_file',
		description:
			'Replace one exact, unique occurrence of old_text in an existing workspace file with new_text.',
		parameters: string_fields({
			path: 'Workspace-relative file path.',
			old_text:
				'Exact text currently in the file, with enough context to be unique.',
			new_text: 'Replacement text.',
		}),
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
	{
		name: 'write_file',
		description:
			'Create a workspace file, or replace an existing file with complete new contents. Missing parent folders are created.',
		parameters: string_fields({
			path: 'Workspace-relative file path.',
			contents: 'Complete file contents, not a diff.',
		}),
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

function change_request(call: ToolCall): ChangeRequest | undefined {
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
		if (typeof value !== 'string' || value.length > contents_limit)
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
