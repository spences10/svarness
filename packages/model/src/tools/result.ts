import type {
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import {
	max_output_chars,
	type ContextStore,
	type ExtraToolImage,
	type ExtraToolResult,
} from '@svarness/domain';

const preview_limit = 2048;

export function tool_result(
	call: ToolCall,
	text: string,
	is_error = false,
	images: readonly ExtraToolImage[] = [],
): ToolResultMessage {
	const content: ToolResultMessage['content'] = [];

	if (text || !images.length) content.push({ type: 'text', text });

	for (const { data, mime } of images)
		content.push({ type: 'image', data, mimeType: mime });

	return {
		role: 'toolResult',
		toolCallId: call.id,
		toolName: call.name,
		content,
		isError: is_error,
		timestamp: Date.now(),
	};
}

export function invalid_args(
	call: ToolCall,
	what = 'expected an object',
) {
	return tool_result(
		call,
		`Invalid ${call.name} arguments: ${what}.`,
		true,
	);
}

export function tool_error(call: ToolCall, cause: unknown) {
	return tool_result(
		call,
		cause instanceof Error && cause.message
			? cause.message.slice(0, 500)
			: `${call.name} failed.`,
		true,
	);
}

export function bounded_result(
	call: ToolCall,
	{ text, is_error }: Pick<ExtraToolResult, 'text' | 'is_error'>,
	summary: string,
	context?: ContextStore,
) {
	return tool_result(
		call,
		bounded_text(call.name, text, context, max_output_chars, summary),
		is_error,
	);
}

export function bounded_text(
	tool: string,
	text: string,
	context: ContextStore | undefined,
	limit: number,
	summary = tool,
) {
	if (text.length <= limit) return text;

	if (!context) {
		const marker = '\n[output omitted]\n';
		const half = Math.floor((limit - marker.length) / 2);

		return text.slice(0, half) + marker + text.slice(-half);
	}

	const title = summary.slice(0, 200);

	const { id, bytes, lines, chunks } = context.capture({
		tool,
		summary: title,
		text,
	});

	return `Output of ${title} was ${bytes} bytes (${lines} lines), stored as context source ${id} in ${chunks} chunks. Use context_search or context_get to retrieve parts.\n\nPreview:\n${text.slice(0, preview_limit)}`;
}
