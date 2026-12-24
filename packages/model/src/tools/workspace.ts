import type { ToolCall } from '@earendil-works/pi-ai';
import { ToolFailure } from '@svarness/core';
import {
	list_entries,
	read_page_bytes,
	read_page_lines,
	type ReadOptions,
	type ReplyInput,
	type WorkspaceTools,
} from '@svarness/domain';
import { image_mime } from '@svarness/rules';
import { define_tool, path_field } from './definition.ts';
import { tool_error, tool_result } from './result.ts';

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
			`Run a JavaScript async function body. Filter large command results locally and return only what you need. await tools.read({path:'README.md'}) returns the file text; await tools.list({path:'.'}) returns one string with an entry per line, not an array.${extra} A call resolves to the tool's structured result when it has one, and to its text otherwise. ALL_TOOLS lists every script tool; await describe_tool(name) shows its arguments and result; await search_tools(query) ranks them; await api() lists signatures and narrows to the groups or queries you pass. Use return or text(value) for output, exit() to finish early, and store(key, value) or load(key) for small values between scripts. Available local tools can include edit_file, write_file and run_command. Tools may have side effects. A call that fails rejects.`,
			{
				code: {
					type: 'string',
					description: 'Non-empty JavaScript function body.',
				},
			},
			['code'],
		),
	] satisfies { name: 'read' | 'list' | 'codemode' }[];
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

		return tool_result(call, output);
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
