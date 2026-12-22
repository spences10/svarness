import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { ExtraTool, ToolDisplay } from '@svarness/domain';
import { invalid_args, tool_error, tool_result } from './result.ts';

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
	display: ToolDisplay,
) {
	if (tool.label?.trim()) display.label = tool.label;

	if (tool.expandable !== undefined)
		display.expandable = tool.expandable;

	if (call.argumentsError !== undefined || !call.arguments)
		return invalid_args(call);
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

		return tool_result(
			call,
			left_out > 0
				? `${text}\n[${left_out} image${left_out === 1 ? '' : 's'} too large to send]`
				: text,
			!!is_error,
			sent,
		);
	} catch (error) {
		return tool_error(call, error);
	}
}
