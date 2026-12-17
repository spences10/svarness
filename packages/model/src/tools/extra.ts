import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { ExtraTool } from '@svarness/domain';
import { tool_result } from './workspace.ts';

const result_limit = 32_000;

const image_limit = 7_000_000;

export const declared = (tool: ExtraTool) => tool.codemode !== 'only';

export const scriptable = (tool: ExtraTool) =>
	tool.codemode !== undefined;

export const extra_tool_definitions = (
	tools: readonly ExtraTool[],
	taken: readonly Tool[],
): Tool[] =>
	tools
		.filter(declared)
		.flatMap(({ name, description, parameters }) =>
			taken.some((other) => other.name === name)
				? []
				: [{ name, description, parameters }],
		);

export async function run_extra(
	call: ToolCall,
	tool: ExtraTool,
	signal: AbortSignal,
	on_tool: (name: string) => void,
	full_text = false,
) {
	if (call.argumentsError !== undefined || !call.arguments)
		return tool_result(
			call,
			`Invalid ${call.name} arguments: expected an object.`,
			true,
		);
	on_tool(call.name);

	try {
		const { text, is_error, images } = await tool.run(
			call.arguments,
			signal,
			call.id,
		);

		const sent = (images ?? []).filter(
			(image) => image.data.length <= image_limit,
		);

		const left_out = (images?.length ?? 0) - sent.length;
		const output = full_text ? text : text.slice(0, result_limit);

		return tool_result(
			call,
			left_out > 0
				? `${output}\n[${left_out} image${left_out === 1 ? '' : 's'} too large to send]`
				: output,
			!!is_error,
			sent.map(({ data, mime }) => ({
				type: 'image',
				data,
				mimeType: mime,
			})),
		);
	} catch (error) {
		return tool_result(
			call,
			error instanceof Error && error.message
				? error.message.slice(0, 500)
				: `${call.name} failed.`,
			true,
		);
	}
}
