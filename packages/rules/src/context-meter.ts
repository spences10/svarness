// How full the context was at the last request, from numbers already recorded.
import type {
	ChatMessage,
	ContextMeter,
	TraceSpan,
} from '@svarness/domain';

// From this share of the window the meter turns to the warning colour.
export const warn_percent = 80;

// Live requests have all three counts. A saved trace may lack one.
export const request_context = (
	r: Pick<
		TraceSpan,
		'input_tokens' | 'cache_read_tokens' | 'cache_write_tokens'
	>,
) =>
	(r.input_tokens ?? 0) +
	(r.cache_read_tokens ?? 0) +
	(r.cache_write_tokens ?? 0);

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
