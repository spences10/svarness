import type { RequestRecord } from '../contracts.ts';
import type { ObservabilityTotals } from '../observability-report.ts';
import type { TraceSpan } from '../trace.ts';

export const request_record = (
	over: Partial<RequestRecord> = {},
): RequestRecord => ({
	started_at: 0,
	ended_at: 0,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0,
	...over,
});

export const empty_totals = (): ObservabilityTotals => ({
	cost_usd: 0,
	sessions: 0,
	turns: 0,
	requests: 0,
	tool_calls: 0,
	tool_errors: 0,
	error_rate: 0,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
});

export const trace_span = (
	id: number,
	extra: Partial<TraceSpan> = {},
): TraceSpan => ({
	id,
	kind: 'tool',
	name: `tool${id}`,
	started_at: 1000 + id * 100,
	ended_at: 1000 + id * 100 + 50,
	duration_ms: 50,
	failed: false,
	error_text: null,
	exit_code: null,
	provider: null,
	model: null,
	input_tokens: null,
	output_tokens: null,
	cache_read_tokens: null,
	cache_write_tokens: null,
	cost_usd: null,
	child_sessions: [],
	...extra,
});
