// Masking secrets in every tool result the model reads. The mask comes
// from the workspace tools (@svarness/local); this applies it.
import type {
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import {
	type ExtraTool,
	marker_count,
	type ReplyInput,
	type SecretMask,
	ToolFailure,
	type WorkspaceTools,
} from '@svarness/core';
import {
	change_request,
	change_tool_names,
} from './workspace-tools.ts';

// The mask, adding up how many values it replaced.
export function counting(mask: SecretMask) {
	let count = 0;

	return {
		text: (text: string) => {
			const out = mask(text);
			count += out.count;

			return out.text;
		},
		get count() {
			return count;
		},
	};
}

// A message written for the model can echo a path or a script's output, so
// it is masked like a result.
async function mask_failure(
	text: (text: string) => string,
	run: () => Promise<string>,
) {
	try {
		return await run();
	} catch (error) {
		throw error instanceof ToolFailure
			? new ToolFailure(text(error.message))
			: error;
	}
}

// The tool with its result text masked.
const masked_tool = (
	tool: ExtraTool,
	text: (text: string) => string,
): ExtraTool => ({
	...tool,
	run: async (args, signal, call_id) => {
		const result = await tool.run(args, signal, call_id);

		return { ...result, text: text(result.text) };
	},
});

// Tool and command output masked where it is produced: before it is cut
// to size or stored in the context sidecar.
export function masked_sources(
	text: (text: string) => string,
	input: ReplyInput,
	tools?: WorkspaceTools,
) {
	const on_command = input.on_command;

	return {
		tools: tools && {
			read: async (path: string, signal: AbortSignal) =>
				mask_failure(text, async () =>
					text(await tools.read(path, signal)),
				),
			list: async (path: string, signal: AbortSignal) =>
				mask_failure(text, async () =>
					text(await tools.list(path, signal)),
				),
			// What an extension tool returns is masked before the script sees
			// it, as it would be before the model saw it.
			codemode: async (
				code: string,
				signal: AbortSignal,
				extra?: readonly ExtraTool[],
			) =>
				mask_failure(text, async () =>
					text(
						await tools.codemode(
							code,
							signal,
							extra?.map((tool) => masked_tool(tool, text)),
						),
					),
				),
		},
		input: on_command
			? {
					...input,
					on_command: async (
						request: Parameters<typeof on_command>[0],
					) => {
						const outcome = await on_command(request);

						return { ...outcome, text: text(outcome.text) };
					},
				}
			: input,
	};
}

// The result with every text block masked.
export function masked_result(
	result: ToolResultMessage,
	text: (text: string) => string,
): ToolResultMessage {
	return {
		...result,
		content: result.content.map((block) =>
			block.type === 'text'
				? { ...block, text: text(block.text) }
				: block,
		),
	};
}

// Why a write is refused: it would put markers from masked output into a
// file in place of the real values. An edit may keep markers its old text
// already had.
export function marker_write(call: ToolCall): string | undefined {
	const request = change_tool_names.includes(call.name)
		? change_request(call)
		: undefined;

	if (!request) return undefined;

	const added =
		'contents' in request
			? marker_count(request.contents)
			: marker_count(request.new_text) -
				marker_count(request.old_text);

	return added > 0
		? 'Not written: the new text has [REDACTED:…] markers from masked tool output, which would replace the real values in the file. Edit around the masked values instead. Turning off Mask secrets in settings allows writing markers.'
		: undefined;
}
