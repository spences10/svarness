import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import { max_script_chars, type ViewPort } from '@svarness/core';
import { max_template_bytes } from '@svarness/views';
import { tool_result } from './workspace.ts';

const name_limit = 64;
const view_fields = ['name', 'template', 'script'];

export const view_tools: Tool[] = [
	{
		name: 'create_view',
		description:
			'Show a small view in your reply: the script gathers data in the read-only codemode sandbox (tools.read returns text, tools.list returns one string with an entry per line; no shell) and returns JSON; the template lays it out with the allowed components. Returns what was shown, or why the template or script was rejected. Nothing is shown on a rejection, so fix it and call again.',
		parameters: {
			type: 'object',
			properties: {
				name: {
					type: 'string',
					description: `Short title, at most ${name_limit} letters, digits, spaces, dots, dashes or underscores.`,
				},
				template: {
					type: 'string',
					description: `Restricted Svelte template, at most ${max_template_bytes} bytes, that reads \`data\`.`,
				},
				script: {
					type: 'string',
					description: `Codemode async function body that returns the JSON data, at most ${max_script_chars} characters.`,
				},
			},
			required: view_fields,
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

// The checked arguments to create, or the problem to report to the model.
function view_args(
	call: ToolCall,
): Parameters<ViewPort['create']> | string {
	const args = call.arguments;

	if (call.argumentsError !== undefined || !args)
		return 'the arguments were not valid JSON; send name, template and script as strings.';

	const extra = Object.keys(args).filter(
		(key) => !view_fields.includes(key),
	);

	if (extra.length)
		return `unknown argument ${extra.map((key) => `"${key}"`).join(', ')}; send only name, template and script.`;

	const values: Record<string, string> = {};

	for (const key of view_fields) {
		const value = args[key];

		if (typeof value !== 'string')
			return `${key} is required and must be a string.`;

		if (value.includes('\0'))
			return `${key} contains a NUL character.`;
		values[key] = value;
	}

	const { name, template, script } = values;

	if (!name.trim()) return 'name is empty.';

	if (name.length > name_limit)
		return `name is ${name.length} characters; the limit is ${name_limit}.`;

	if (Buffer.byteLength(template) > max_template_bytes)
		return `template is ${Buffer.byteLength(template)} bytes; the limit is ${max_template_bytes}. Show less.`;

	if (!script.trim()) return 'script is empty.';

	if (script.length > max_script_chars)
		return `script is ${script.length} characters; the limit is ${max_script_chars}.`;

	return [name, template, script];
}

export async function run_view(
	call: ToolCall,
	views: ViewPort,
	signal: AbortSignal,
	on_tool?: (name: string) => void,
) {
	const args = view_args(call);

	if (typeof args === 'string')
		return tool_result(
			call,
			`Invalid create_view arguments: ${args} Nothing was shown.`,
			true,
		);
	on_tool?.(call.name);

	try {
		const { text, is_error } = await views.create(...args);

		return tool_result(call, text, is_error);
	} catch (error) {
		signal.throwIfAborted();

		return tool_result(
			call,
			error instanceof Error && error.message
				? error.message.slice(0, 500)
				: 'create_view failed.',
			true,
		);
	}
}
