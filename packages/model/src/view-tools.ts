import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { ViewPort } from '@svarness/core';
import { max_template_bytes } from '@svarness/views';
import { tool_result } from './workspace-tools';

const name_limit = 64;
const script_limit = 16_384;

export const view_tools: Tool[] = [
	{
		name: 'create_view',
		description:
			'Show a small view in your reply: the script gathers data in the read-only codemode sandbox and returns JSON; the template lays it out with the allowed components. Returns what was shown, or why the template or script was rejected.',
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
					description: `Codemode async function body that returns the JSON data, at most ${script_limit} characters.`,
				},
			},
			required: ['name', 'template', 'script'],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

export async function run_view(
	call: ToolCall,
	views: ViewPort,
	on_tool?: (name: string) => void,
) {
	const args = call.arguments;
	const { name, template, script } = args ?? {};

	if (
		call.argumentsError !== undefined ||
		!args ||
		Object.keys(args).length !== 3 ||
		typeof name !== 'string' ||
		!name.trim() ||
		name.length > name_limit ||
		typeof template !== 'string' ||
		Buffer.byteLength(template) > max_template_bytes ||
		typeof script !== 'string' ||
		!script.trim() ||
		script.length > script_limit ||
		[name, template, script].some((value) => value.includes('\0'))
	)
		return tool_result(
			call,
			'Invalid create_view arguments: expected bounded name, template and script strings.',
			true,
		);
	on_tool?.(call.name);

	try {
		const outcome = await views.create(name, template, script);

		return tool_result(
			call,
			outcome,
			!outcome.startsWith('Showing view'),
		);
	} catch (error) {
		return tool_result(
			call,
			error instanceof Error && error.message
				? error.message.slice(0, 500)
				: 'create_view failed.',
			true,
		);
	}
}
