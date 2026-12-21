import type { JsonValue } from './extra-tools.ts';
import type { ToolScope } from './observability-report.ts';
import type { TokenTotals, TraceUsage } from './usage.ts';

export type TraceSpanKind = 'request' | 'tool' | 'check';

export type TraceSpan = TraceUsage & {
	id: number;
	kind: TraceSpanKind;
	parent_id?: number;
	tool_scope?: ToolScope;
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
	child_sessions: readonly string[];
};

export type TraceRun = TokenTotals & {
	turn_id: string;
	started_at: number;
	ended_at: number;
	spans: readonly TraceSpan[];
	requests: number;
	tools: number;
	nested_tools: number;
	failures: number;
	reverted: 'undo' | 'rewind' | null;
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
