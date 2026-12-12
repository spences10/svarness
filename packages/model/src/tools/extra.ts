// Tools extensions add: how they are offered and how a call runs.
import type { Tool } from '@earendil-works/pi-ai';
import type {
	ExtraTool,
	ExtraToolResult,
	JsonObject,
} from '@svarness/core';

// The most an extension tool may send back to the model.
const result_limit = 32_000;

// The most base64 data one image may have, about the 5 MB an attached
// image may be.
const image_limit = 7_000_000;

// The tools the model may call itself: all but those only codemode scripts
// call.
export const declared = (tools: readonly ExtraTool[]) =>
	tools.filter((tool) => tool.codemode !== 'only');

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

// Scripts keep the full result and substitute their own image placeholders.
export async function run_extra(
	tool: ExtraTool,
	args: JsonObject,
	signal: AbortSignal,
	call_id?: string,
): Promise<ExtraToolResult> {
	try {
		const {
			text: raw,
			images = [],
			is_error,
		} = await tool.run(args, signal, call_id);

		if (call_id === undefined) return { text: raw, images, is_error };

		const sent = images.filter(
			(image) => image.data.length <= image_limit,
		);

		const left_out = images.length - sent.length;
		let text = raw.slice(0, result_limit);

		if (left_out)
			text += `\n[${left_out} image${left_out === 1 ? '' : 's'} too large to send]`;

		return { text, is_error, images: sent };
	} catch (error) {
		return {
			text:
				error instanceof Error && error.message
					? error.message.slice(0, 500)
					: `${tool.name} failed.`,
			is_error: true,
		};
	}
}
