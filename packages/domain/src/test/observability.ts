import type { RequestRecord } from '../contracts.ts';
import type { ObservabilityTotals } from '../observability-report.ts';
import type { SessionTrace, TraceRun, TraceSpan } from '../trace.ts';
import { empty_request_usage } from '../usage.ts';

export const request_record = (
	over: Partial<RequestRecord> = {},
): RequestRecord => ({
	started_at: 0,
	ended_at: 0,
	...empty_request_usage(),
	...over,
});

export const empty_totals = (): ObservabilityTotals => ({
	...empty_request_usage(),
	sessions: 0,
	turns: 0,
	requests: 0,
	tool_calls: 0,
	tool_errors: 0,
	nested_tool_calls: 0,
	nested_tool_errors: 0,
	error_rate: 0,
});

export const trace_span = (
	id: number,
	extra: Partial<TraceSpan> = {},
): TraceSpan => ({
	id,
	kind: 'tool',
	tool_scope:
		(extra.kind && extra.kind !== 'tool') || extra.ended_at === null
			? undefined
			: extra.parent_id === undefined
				? 'direct'
				: 'nested',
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

export const trace_run = (
	turn_id: string,
	spans: TraceSpan[],
	reverted: TraceRun['reverted'] = null,
): TraceRun => ({
	turn_id,
	started_at: Math.min(...spans.map((s) => s.started_at)),
	ended_at: Math.max(
		...spans.flatMap((s) =>
			s.kind === 'check' ? [] : [s.ended_at ?? s.started_at],
		),
	),
	spans,
	requests: spans.filter((s) => s.kind === 'request').length,
	tools: spans.filter((s) => s.tool_scope === 'direct').length,
	nested_tools: spans.filter((s) => s.tool_scope === 'nested').length,
	failures: spans.filter((s) => s.failed).length,
	reverted,
	input_tokens: 0,
	output_tokens: 0,
	cost_usd: 0,
});

export const trace_fixture = (
	session_id: string,
	...runs: TraceRun[]
): SessionTrace => ({
	session_id,
	workspace: '/w',
	started_at: runs[0]?.started_at ?? null,
	ended_at: runs.at(-1)?.ended_at ?? null,
	failures: runs.reduce((sum, run) => sum + run.failures, 0),
	last_event: 0,
	events: [],
	capped: false,
	prompts: runs.map((run, ordinal) => ({ ordinal, runs: [run] })),
});
