import type { Conversation } from '@svarness/core';
import type {
	ChatMessage,
	JsonValue,
	RequestRecord,
} from '@svarness/domain';
import { last_request } from '@svarness/rules';
import { redact_text } from '@svarness/local';
import type { Redact } from '@svarness/observability';
import * as v from 'valibot';

// Rounds are append-only until compaction removes the whole list. Don't
// rescan all previous tool output for secrets on every save of the session.
const masked = new WeakMap<unknown[], unknown[]>();

function saved_rounds(messages: unknown[], redact?: Redact) {
	const previous = masked.get(messages);

	if (previous?.length === messages.length) return previous;

	const mask =
		redact?.snapshot?.() ??
		redact ??
		((s: string) => redact_text(s).text);

	// Mask individual strings before escaping newlines, and structured
	// arguments as a whole so credential field names are visible too.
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

// Capture the breakdown against the prompt that produced the request, not
// the current model's prompt after a switch, rewind or restart.
const measured = new WeakMap<
	RequestRecord,
	NonNullable<ChatMessage['saved_request']>
>();

export function session_context(
	chat: Conversation,
	messages: readonly ChatMessage[],
) {
	const latest = last_request(messages);

	return (message: ChatMessage) => {
		const { tool_context } = message;
		const request = last_request([message]);

		if (
			request &&
			request === latest &&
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
