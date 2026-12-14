// How full the context was at the last request, from numbers already recorded.
import type { ChatMessage, RequestRecord } from './contracts.ts';

// From this share of the window the meter turns to the warning colour.
export const warn_percent = 80;

// What a request sent: input, cache read and cache write.
export const request_context = (r: RequestRecord) =>
	r.input_tokens + r.cache_read_tokens + r.cache_write_tokens;

// The latest request that finished and sent something.
export function last_request(
	messages: readonly ChatMessage[],
): ChatMessage['saved_request'] {
	for (let i = messages.length - 1; i >= 0; i--) {
		const { telemetry, saved_request } = messages[i];

		if (saved_request) return saved_request;
		const requests = telemetry?.requests ?? [];

		for (let j = requests.length - 1; j >= 0; j--)
			if (!requests[j].error && request_context(requests[j]) > 0)
				return requests[j];
	}

	return undefined;
}

export type ContextMeter = {
	used: number;
	window: number;
	percent: number;
	warn: boolean;
};

// Undefined when there is no request yet or the window is unknown.
export function context_meter(
	messages: readonly ChatMessage[],
): ContextMeter | undefined {
	const request = last_request(messages);
	const window = request?.context_window;

	if (!request || !window || window <= 0) return undefined;

	// A compaction since that request: its estimate until the next one.
	const compacted = messages.findLast(
		(m) => m.compaction,
	)?.compaction;

	const used =
		compacted && compacted.created_at >= request.ended_at
			? compacted.tokens_after
			: request_context(request);

	return {
		used,
		window,
		percent: Math.round((used / window) * 100),
		warn: (used / window) * 100 >= warn_percent,
	};
}

// One part of what fills the context, as an estimate scaled to the last
// request's real input count.
export type ContextPart = {
	label: string;
	tokens: number;
};

export type ContextBreakdown = {
	// The last request's input tokens: input, cache read and cache write.
	used: number;
	window?: number;
	// What the estimates added up to before they were scaled to `used`.
	estimated: number;
	// Largest first.
	parts: ContextPart[];
};
