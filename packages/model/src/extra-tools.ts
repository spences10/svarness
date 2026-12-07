// Tools extensions add: how they are offered and how a call runs.
import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { ExtraTool } from '@svarness/core';
import { tool_result } from './workspace-tools';

// The most an extension tool may send back to the model.
const result_limit = 32_000;

// The tools as the model is offered them, leaving out any whose name another
// tool already has.
export const extra_tool_definitions = (
	tools: readonly ExtraTool[],
	taken: readonly Tool[],
): Tool[] =>
	tools.flatMap(({ name, description, parameters }) =>
		taken.some((other) => other.name === name)
			? []
			: [
					{
						name,
						description,
						// SAFETY: an extension declares a JSON Schema object, which
						// is what a Tool's parameters hold.
						parameters: parameters as Tool['parameters'],
					},
				],
	);

export async function run_extra(
	call: ToolCall,
	tool: ExtraTool,
	signal: AbortSignal,
	on_tool: (name: string) => void,
) {
	if (call.argumentsError !== undefined || !call.arguments)
		return tool_result(
			call,
			`Invalid ${call.name} arguments: expected an object.`,
			true,
		);
	on_tool(call.name);

	try {
		const { text, is_error } = await tool.run(
			call.arguments,
			signal,
			call.id,
		);

		return tool_result(call, text.slice(0, result_limit), !!is_error);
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
