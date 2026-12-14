import { transcript_text } from '@svarness/core';
import type {
	ChatMessage,
	JsonValue,
	ReplyEvent,
} from '@svarness/domain';
import { createHash } from 'node:crypto';
import * as v from 'valibot';
import type { Redact } from './payload.ts';

const digest = (text: string) =>
	createHash('sha256').update(text).digest('hex');

// One saved assistant message can contain many model calls and tool receipts.
// Record only the location and fingerprint of this call's masked visible text.
// Thinking and tool arguments never enter the accumulator.
export function response_ranges(
	messages: () => readonly ChatMessage[],
	redact: Redact,
) {
	let visible = '';

	return (event: ReplyEvent) => {
		if (event.type === 'text') visible += event.delta;

		if (event.type !== 'request') return event;
		const text = visible.trim();
		visible = '';
		const message = messages().at(-1);

		if (!text || message?.role !== 'assistant') return event;

		try {
			const mask = redact.snapshot?.() ?? redact;
			const response = mask(text);

			const offset = mask(transcript_text(message)).lastIndexOf(
				response,
			);

			if (offset < 0) return event;

			return {
				...event,
				response_start: offset,
				response_length: response.length,
				response_hash: digest(response),
			};
		} catch {
			// Failure to describe an optional preview must not stop a reply.
			return event;
		}
	};
}

const response_position = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(0),
);

const response_range = v.object({
	response_start: response_position,
	response_length: response_position,
	response_hash: v.string(),
});

// Always mask the entire message before slicing. A changed transcript, a new
// redaction rule or a truncated event must not reveal a neighbouring call.
export function matched_response(
	payload: JsonValue | undefined,
	masked: string,
) {
	const parsed = v.safeParse(response_range, payload);

	if (!parsed.success) return;

	const {
		response_start: start,
		response_length: length,
		response_hash: hash,
	} = parsed.output;

	const text = masked.slice(start, start + length);

	return digest(text) === hash ? text : undefined;
}
