// Tools extensions add: how they are offered and how a call runs.
import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { ExtraTool } from '@svarness/core';
import { tool_result } from './workspace-tools.ts';

// The most an extension tool may send back to the model.
const result_limit = 32_000;

// The most base64 data one image may have, about the 5 MB an attached
// image may be.
const image_limit = 7_000_000;

// The tools the model may call itself: all but those only codemode scripts
// call.
export const declared = (tools: readonly ExtraTool[]) =>
	tools.filter((tool) => tool.codemode !== 'only');

// The tools codemode scripts may call.
export const scriptable = (tools: readonly ExtraTool[]) =>
	tools.filter((tool) => tool.codemode !== undefined);

// The tools as the model is offered them, leaving out any whose name another
// tool already has.
export const extra_tool_definitions = (
	tools: readonly ExtraTool[],
	taken: readonly Tool[],
): Tool[] =>
	declared(tools).flatMap(({ name, description, parameters }) =>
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
				? `${text.slice(0, result_limit)}\n[${left_out} image${left_out === 1 ? '' : 's'} too large to send]`
				: text.slice(0, result_limit),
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
