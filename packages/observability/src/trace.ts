// What one session did, read back from the event log as a trace: each
// prompt as runs, each run as spans (model requests and tool calls) on
// one time axis.
import type {
	TracePrompt,
	TraceRun,
	SessionTrace,
	TraceSpan,
	TraceSpanDetail,
} from '@svarness/core';
import type { Database } from 'bun:sqlite';
import * as v from 'valibot';
import type { Where } from './rows';

// The most events one trace reads, newest kept.
export const max_trace_events = 5000;

type Row = {
	id: number;
	turn_id: string;
	turn_ordinal: number;
	ts: number;
	type: 'tool_start' | 'tool_end' | 'request';
	provider: string | null;
	model: string | null;
	call_id: string | null;
	tool_name: string | null;
	is_error: 0 | 1 | null;
	error_text: string | null;
	exit_code: number | null;
	duration_ms: number | null;
	input_tokens: number | null;
	output_tokens: number | null;
	cache_read_tokens: number | null;
	cache_write_tokens: number | null;
	cost_usd: number | null;
};

const columns = `id, turn_id, turn_ordinal, ts, type, provider, model, call_id,
	tool_name, is_error, error_text, exit_code, duration_ms, input_tokens,
	output_tokens, cache_read_tokens, cache_write_tokens, cost_usd`;

function request_span(row: Row): TraceSpan {
	return {
		id: row.id,
		kind: 'request',
		name: row.model ?? 'model',
		started_at: row.ts - (row.duration_ms ?? 0),
		ended_at: row.ts,
		duration_ms: row.duration_ms,
		failed: row.is_error === 1,
		error_text: row.error_text,
		exit_code: null,
		provider: row.provider,
		model: row.model,
		input_tokens: row.input_tokens,
		output_tokens: row.output_tokens,
		cache_read_tokens: row.cache_read_tokens,
		cache_write_tokens: row.cache_write_tokens,
		cost_usd: row.cost_usd,
		child_sessions: [],
	};
}

// A tool call from its start row and its end row. Either can be missing: a
// call still running or never finished has no end; a dropped write can
// leave an end with no start.
function tool_span(
	start: Row | undefined,
	end: Row | undefined,
): TraceSpan {
	const row = end ?? start;

	if (!row) throw new Error('A tool span needs a row.');

	return {
		id: start?.id ?? row.id,
		kind: 'tool',
		name: row.tool_name ?? 'tool',
		started_at: end ? end.ts - (end.duration_ms ?? 0) : row.ts,
		ended_at: end?.ts ?? null,
		duration_ms: end?.duration_ms ?? null,
		failed: end?.is_error === 1,
		error_text: end?.error_text ?? null,
		exit_code: end?.exit_code ?? null,
		provider: null,
		model: null,
		input_tokens: null,
		output_tokens: null,
		cache_read_tokens: null,
		cache_write_tokens: null,
		cost_usd: null,
		child_sessions: [],
	};
}

function run_of(turn_id: string, rows: readonly Row[]): TraceRun {
	const starts = new Set<string>();
	const ends = new Map<string, Row>();

	for (const row of rows)
		if (row.call_id && row.type === 'tool_start')
			starts.add(row.call_id);
		else if (row.call_id && row.type === 'tool_end')
			ends.set(row.call_id, row);

	const spans: TraceSpan[] = [];

	for (const row of rows) {
		if (row.type === 'request') spans.push(request_span(row));
		else if (row.type === 'tool_start' && row.call_id)
			spans.push(tool_span(row, ends.get(row.call_id)));
		// An end whose start was never written.
		else if (
			row.type === 'tool_end' &&
			!(row.call_id && starts.has(row.call_id))
		)
			spans.push(tool_span(undefined, row));
	}

	spans.sort((a, b) => a.started_at - b.started_at || a.id - b.id);

	let input_tokens = 0;
	let output_tokens = 0;
	let cost_usd = 0;

	for (const span of spans) {
		input_tokens += span.input_tokens ?? 0;
		output_tokens += span.output_tokens ?? 0;
		cost_usd += span.cost_usd ?? 0;
	}

	return {
		turn_id,
		started_at: Math.min(...spans.map((s) => s.started_at)),
		ended_at: Math.max(
			...spans.map((s) => s.ended_at ?? s.started_at),
		),
		spans,
		requests: spans.filter((s) => s.kind === 'request').length,
		tools: spans.filter((s) => s.kind === 'tool').length,
		failures: spans.filter((s) => s.failed).length,
		input_tokens,
		output_tokens,
		cost_usd,
	};
}

// A session's trace. Prompts are in turn order, runs of one prompt in the
// order they started. `where.workspace` scopes it: another workspace's
// session of the same id is not read.
export function session_trace(
	db: Database,
	{ workspace, session_id }: Where,
	limit = max_trace_events,
): SessionTrace {
	// Newest first so the cap drops the oldest, then back into order.
	const newest = db
		.query<Row, [string, string, number]>(
			`SELECT ${columns} FROM events WHERE workspace = ? AND session_id = ?
			ORDER BY id DESC LIMIT ?`,
		)
		.all(workspace, session_id, limit + 1);

	const capped = newest.length > limit;
	const rows = newest.slice(0, limit).reverse();
	const by_run = new Map<string, Row[]>();

	for (const row of rows) {
		const held = by_run.get(row.turn_id) ?? [];
		held.push(row);
		by_run.set(row.turn_id, held);
	}

	const by_prompt = new Map<number, TraceRun[]>();

	for (const [turn_id, held] of by_run) {
		const ordinal = held[0].turn_ordinal;
		const runs = by_prompt.get(ordinal) ?? [];
		runs.push(run_of(turn_id, held));
		by_prompt.set(ordinal, runs);
	}

	const prompts: TracePrompt[] = [...by_prompt]
		.map(([ordinal, runs]) => ({
			ordinal,
			runs: runs.sort((a, b) => a.started_at - b.started_at),
		}))
		.sort((a, b) => a.ordinal - b.ordinal);

	const runs = prompts.flatMap((p) => p.runs);

	return {
		session_id,
		started_at: runs.length
			? Math.min(...runs.map((r) => r.started_at))
			: null,
		ended_at: runs.length
			? Math.max(...runs.map((r) => r.ended_at))
			: null,
		prompts,
		failures: runs.reduce((sum, run) => sum + run.failures, 0),
		last_event: rows.at(-1)?.id ?? 0,
		capped,
	};
}

type DetailRow = Row & { payload_json: string; truncated: 0 | 1 };

// What a row's payload holds that the page shows. Arguments are parsed
// JSON when they were valid, so they are written out again as text.
const payload_schema = v.object({
	arguments: v.optional(
		v.pipe(
			v.unknown(),
			v.transform((value) =>
				v.is(v.string(), value)
					? value
					: JSON.stringify(value, null, 2),
			),
		),
	),
	output: v.optional(v.string()),
	stop_reason: v.optional(v.string()),
});

function stored_of(json: string) {
	try {
		const parsed = v.safeParse(payload_schema, JSON.parse(json));

		return parsed.success ? parsed.output : {};
	} catch {
		return {};
	}
}

// One span of a session by `TraceSpan.id`, or undefined when the session has
// none with it. A tool call's end row is found through its start row.
export function span_detail(
	db: Database,
	{ workspace, session_id }: Where,
	id: number,
): TraceSpanDetail | undefined {
	const row = db
		.query<DetailRow, [number, string, string]>(
			`SELECT ${columns}, payload_json, truncated FROM events
			WHERE id = ? AND workspace = ? AND session_id = ?`,
		)
		.get(id, workspace, session_id);

	if (!row) return undefined;

	const partner =
		row.type === 'tool_start' && row.call_id
			? db
					.query<DetailRow, [string, string]>(
						`SELECT ${columns}, payload_json, truncated FROM events
						WHERE turn_id = ? AND call_id = ? AND type = 'tool_end'`,
					)
					.get(row.turn_id, row.call_id)
			: undefined;

	const end = row.type === 'tool_end' ? row : (partner ?? undefined);
	const stored = stored_of((end ?? row).payload_json);

	const span =
		row.type === 'request'
			? request_span(row)
			: tool_span(row.type === 'tool_start' ? row : undefined, end);

	return {
		...span,
		turn_id: row.turn_id,
		turn_ordinal: row.turn_ordinal,
		call_id: row.call_id,
		arguments: stored.arguments ?? null,
		output: stored.output ?? null,
		stop_reason: stored.stop_reason ?? null,
		truncated: (end ?? row).truncated === 1,
	};
}

// The store's trace methods. Held events are written first (`flush`), so a
// turn still running shows what it has done.
export function trace_reader(db: Database, flush: () => void) {
	return {
		trace(where: Where) {
			flush();

			return session_trace(db, where);
		},
		// One span of that trace, with its arguments and output.
		span(where: Where, id: number) {
			flush();

			return span_detail(db, where, id);
		},
	};
}
