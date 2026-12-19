import type { Conversation } from '@svarness/core';
import type {
	ChatMessage,
	JsonValue,
	RequestRecord,
} from '@svarness/domain';
import { locate_request, message_request } from '@svarness/rules';
import { redact_text } from '@svarness/local';
import type { Redact } from '@svarness/observability';
import * as v from 'valibot';

const masked = new WeakMap<unknown[], unknown[]>();

function saved_rounds(messages: unknown[], redact?: Redact) {
	const previous = masked.get(messages);

	if (previous?.length === messages.length) return previous;

	const mask =
		redact?.snapshot?.() ??
		redact ??
		((s: string) => redact_text(s).text);

	const json = JSON.stringify(messages, (key, value: JsonValue) => {
		if (v.is(v.string(), value)) return mask(value);

		if (key === 'arguments' && value)
			return JSON.parse(mask(JSON.stringify(value)));

		return value;
	});

	const stored: unknown[] = JSON.parse(json);
	masked.set(messages, stored);

	return stored;
}

const measured = new WeakMap<
	RequestRecord,
	NonNullable<ChatMessage['saved_request']>
>();

export function session_context(
	chat: Conversation,
	messages: readonly ChatMessage[],
) {
	const latest = locate_request(messages);

	return (message: ChatMessage, index: number) => {
		const { tool_context } = message;

		const request =
			index === latest?.index
				? latest.request
				: message_request(message);

		if (
			request &&
			index === latest?.index &&
			!message.saved_request &&
			!measured.has(request)
		)
			measured.set(request, {
				...request,
				breakdown: chat.context_breakdown(),
			});

		return {
			saved_request: request && (measured.get(request) ?? request),
			tool_context: tool_context && {
				messages: saved_rounds(tool_context.messages, chat.redact),
				text_end: tool_context.text_end,
				marker_text: message.text,
			},
		};
	};
}
