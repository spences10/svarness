import type { JsonValue } from './extra-tools.ts';

export type TraceSpanKind = 'request' | 'tool' | 'check';

export type TraceSpan = {
	id: number;
	kind: TraceSpanKind;
	parent_id?: number;
	name: string;
	started_at: number;
	ended_at: number | null;
	duration_ms: number | null;
	failed: boolean;
	interrupted?: boolean;
	error_text: string | null;
	exit_code: number | null;
	provider: string | null;
	model: string | null;
	context_window?: number;
	input_tokens: number | null;
	output_tokens: number | null;
	cache_read_tokens: number | null;
	cache_write_tokens: number | null;
	cost_usd: number | null;
	child_sessions: readonly string[];
};

export type TraceRun = {
	turn_id: string;
	started_at: number;
	ended_at: number;
	spans: readonly TraceSpan[];
	requests: number;
	tools: number;
	failures: number;
	reverted: 'undo' | 'rewind' | null;
	input_tokens: number;
	output_tokens: number;
	cost_usd: number;
};

export type TracePrompt = {
	ordinal: number;
	runs: readonly TraceRun[];
};

export type SessionTrace = {
	session_id: string;
	active_turn?: string;
	workspace: string | null;
	started_at: number | null;
	ended_at: number | null;
	prompts: readonly TracePrompt[];
	events: readonly {
		id: number;
		ts: number;
		ordinal: number;
		type: 'tool_start' | 'tool_end' | 'request' | 'check' | 'revert';
		name: string;
		failed: boolean;
	}[];
	failures: number;
	last_event: number;
	capped: boolean;
};

export type TraceRawEvent = {
	id: number;
	ts: number;
	type: SessionTrace['events'][number]['type'];
	turn_id: string;
	turn_ordinal: number;
	sequence: number;
	call_id: string | null;
	failed: boolean;
	truncated: boolean;
	payload: JsonValue;
};

export type TraceSpanDetail = TraceSpan & {
	workspace?: string;
	events?: readonly TraceRawEvent[];
	response_model?: string;
	assistant_response?: string;
	turn_id: string;
	turn_ordinal: number;
	call_id: string | null;
	arguments: string | null;
	output: string | null;
	stop_reason: string | null;
	truncated: boolean;
};
