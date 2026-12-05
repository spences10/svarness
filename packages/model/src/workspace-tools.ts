import type {
	Tool,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type { WorkspaceTools } from '@sth/core';

const path_limit = 4096;
const code_limit = 16_384;
const result_limit = 16_384;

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
