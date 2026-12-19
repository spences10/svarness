import type {
	ChatMessage,
	Compaction,
	ContextMeter,
	RequestRecord,
	TraceSpan,
} from '@svarness/domain';

export const warn_percent = 80;

export const request_context = (
	r: Pick<
		TraceSpan,
		'input_tokens' | 'cache_read_tokens' | 'cache_write_tokens'
	>,
) =>
	(r.input_tokens ?? 0) +
	(r.cache_read_tokens ?? 0) +
	(r.cache_write_tokens ?? 0);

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

export function context_consumption(
	request: RequestRecord | TraceSpan | undefined,
	compaction?: Pick<Compaction, 'created_at' | 'tokens_after'>,
) {
	const window = request?.context_window;
	const timestamp = request?.ended_at ?? undefined;

	const estimated =
		compaction && compaction.created_at >= (timestamp ?? 0);

	return {
		used: estimated
			? compaction.tokens_after
			: request && request_context(request),
		window: window && window > 0 ? window : undefined,
		timestamp: estimated ? compaction.created_at : timestamp,
		estimated,
	};
}

export function context_meter(
	messages: readonly ChatMessage[],
): ContextMeter | undefined {
	const { used, window } = context_consumption(
		last_request(messages),
		messages.findLast((m) => m.compaction)?.compaction,
	);

	if (!window || used === undefined) return undefined;

	return {
		used,
		window,
		percent: Math.round((used / window) * 100),
		warn: (used / window) * 100 >= warn_percent,
	};
}
