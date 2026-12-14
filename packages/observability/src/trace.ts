// What one session did, read back from the event log as a trace: each
// prompt as runs, each run as spans (model requests and tool calls) on
// one time axis.
import type {
	SessionTrace,
	TracePrompt,
	TraceRawEvent,
	TraceRun,
	TraceSpan,
	TraceSpanDetail,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';
import * as v from 'valibot';
import type { Redact } from './payload.ts';
import { raw_event, search_events } from './raw-events.ts';
import type { Where } from './rows.ts';

// The most events one trace reads, newest kept.
export const max_trace_events = 5000;

type Row = {
	id: number;
	workspace: string;
	turn_id: string;
	turn_ordinal: number;
	ts: number;
	type: SessionTrace['events'][number]['type'];
	provider: string | null;
	model: string | null;
	call_id: string | null;
	parent_id: number | null;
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
	context_window: number | null;
	response_model: string | null;
	// For a revert row, what it recorded.
	revert_kind: 'undo' | 'rewind' | null;
};

const columns = `id, workspace, turn_id, turn_ordinal, ts, type, provider, model, call_id,
	tool_name, is_error, error_text, exit_code, duration_ms, input_tokens,
	output_tokens, cache_read_tokens, cache_write_tokens, cost_usd,
	CASE WHEN type = 'tool_start' AND json_valid(payload_json) THEN
		CASE WHEN json_extract(payload_json, '$.parent_call_id') IS NOT NULL THEN (
			SELECT parent.id FROM events parent WHERE parent.turn_id = events.turn_id
			AND parent.session_id = events.session_id AND parent.sequence < events.sequence
			AND parent.type = 'tool_start' AND parent.tool_name = 'codemode'
			AND parent.call_id = json_extract(events.payload_json, '$.parent_call_id')
			ORDER BY parent.sequence DESC LIMIT 1
		) END
	END AS parent_id,
	CASE WHEN type = 'request' AND json_valid(payload_json) THEN json_extract(payload_json, '$.context_window') END AS context_window,
	CASE WHEN type = 'request' AND json_valid(payload_json) THEN json_extract(payload_json, '$.response_model') END AS response_model,
	CASE WHEN type = 'revert' AND json_valid(payload_json) THEN json_extract(payload_json, '$.kind') END AS revert_kind`;

function request_span(row: Row): TraceSpan {
	return {
		id: row.id,
		kind: 'request',
		name:
			v.is(v.string(), row.response_model) &&
			row.response_model &&
			row.response_model !== row.model
				? `${row.model ?? 'model'} → ${row.response_model}`
				: (row.model ?? 'model'),
		started_at: row.ts - (row.duration_ms ?? 0),
		ended_at: row.ts,
		duration_ms: row.duration_ms,
		failed: row.is_error === 1,
		error_text: row.error_text,
		exit_code: null,
		provider: row.provider,
		model: row.model,
		...(row.error_text === 'Request stopped.' && {
			interrupted: true,
		}),
		...(v.is(v.number(), row.context_window) && {
			context_window: row.context_window,
		}),
		input_tokens: row.input_tokens,
		output_tokens: row.output_tokens,
		cache_read_tokens: row.cache_read_tokens,
		cache_write_tokens: row.cache_write_tokens,
		cost_usd: row.cost_usd,
		child_sessions: [],
	};
}

// The check command that ran after the turn. A stopped check has no
// verdict, so it is not drawn as failed.
function check_span(row: Row): TraceSpan {
	return {
		id: row.id,
		kind: 'check',
		name: 'check',
		...(row.is_error === null && { interrupted: true }),
		started_at: row.ts - (row.duration_ms ?? 0),
		ended_at: row.ts,
		duration_ms: row.duration_ms,
		failed: row.is_error === 1,
		error_text: row.error_text,
		exit_code: row.exit_code,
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

// A tool call from its start row and its end row. Either can be missing: a
// call still running or never finished has no end; a dropped write can
// leave an end with no start.
function tool_span(
	start: Row | undefined,
	end: Row | undefined,
	children?: AgentLinks,
): TraceSpan {
	const row = end ?? start;

	if (!row) throw new Error('A tool span needs a row.');

	return {
		id: start?.id ?? row.id,
		...(start?.parent_id && { parent_id: start.parent_id }),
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
		child_sessions: children?.(row.call_id) ?? [],
	};
}

type AgentLinks = (call: string | null) => readonly string[];

function run_of(
	turn_id: string,
	rows: readonly Row[],
	children?: AgentLinks,
): TraceRun {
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
		else if (row.type === 'check') spans.push(check_span(row));
		else if (row.type === 'tool_start' && row.call_id)
			spans.push(tool_span(row, ends.get(row.call_id), children));
		// An end whose start was never written.
		else if (
			row.type === 'tool_end' &&
			!(row.call_id && starts.has(row.call_id))
		)
			spans.push(tool_span(undefined, row, children));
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
		reverted:
			rows.findLast((r) => r.type === 'revert')?.revert_kind ?? null,
		input_tokens,
		output_tokens,
		cost_usd,
	};
}

// A session's trace. Prompts are in turn order, runs of one prompt in the
// order they started. Session IDs are UUIDs, so the id alone finds it,
// whichever workspace recorded it.
export function session_trace(
	db: Database,
	session_id: string,
	limit = max_trace_events,
	agents?: (workspace: string) => AgentLinks,
): SessionTrace {
	// Newest first so the cap drops the oldest, then back into order.
	const newest = db
		.prepare<Row, [string, number]>(
			`SELECT ${columns} FROM events WHERE session_id = ?
			ORDER BY id DESC LIMIT ?`,
		)
		.all(session_id, limit + 1);

	const capped = newest.length > limit;
	const rows = newest.slice(0, limit).reverse();
	const by_run = new Map<string, Row[]>();

	for (const row of rows) {
		const held = by_run.get(row.turn_id) ?? [];
		held.push(row);
		by_run.set(row.turn_id, held);
	}

	const by_prompt = new Map<number, TraceRun[]>();
	const workspace = rows.at(-1)?.workspace ?? null;
	const children = workspace ? agents?.(workspace) : undefined;

	for (const [turn_id, held] of by_run) {
		// Only a revert is left, the run's own events having been pruned.
		if (held.every((r) => r.type === 'revert')) continue;

		const ordinal = held[0].turn_ordinal;
		const runs = by_prompt.get(ordinal) ?? [];
		runs.push(run_of(turn_id, held, children));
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
		workspace,
		started_at: runs.length
			? Math.min(...runs.map((r) => r.started_at))
			: null,
		ended_at: runs.length
			? Math.max(...runs.map((r) => r.ended_at))
			: null,
		prompts,
		events: rows.map((row) => ({
			id: row.id,
			ts: row.ts,
			ordinal: row.turn_ordinal,
			type: row.type,
			name: row.tool_name ?? row.model ?? row.revert_kind ?? row.type,
			failed: row.is_error === 1,
		})),
		failures: runs.reduce((sum, run) => sum + run.failures, 0),
		last_event: rows.at(-1)?.id ?? 0,
		capped,
	};
}

type DetailRow = Row & {
	payload_json: string;
	sequence: number;
	truncated: 0 | 1;
};

const detail_columns = `${columns}, sequence, payload_json, truncated`;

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
	command: v.optional(v.string()),
	stop_reason: v.optional(v.string()),
	response_model: v.optional(v.string()),
});

function event_row(db: Database, session: string, id: number) {
	return db
		.prepare<DetailRow, [number, string]>(
			`SELECT ${detail_columns} FROM events WHERE id = ? AND session_id = ?`,
		)
		.get(id, session);
}

// The event table can open either half of a call. Never pair an ID
// reused in another run, or an end recorded before the start.
function paired_rows(db: Database, session: string, row: DetailRow) {
	if (
		!row.call_id ||
		(row.type !== 'tool_end' && row.type !== 'tool_start')
	)
		return [row];
	const start = row.type === 'tool_start';

	const partner = db
		.prepare<DetailRow>(
			`SELECT ${detail_columns} FROM events
			WHERE session_id = ? AND turn_id = ? AND call_id = ? AND type = ?
			AND sequence ${start ? '>' : '<'} ? ORDER BY sequence ${start ? 'ASC' : 'DESC'} LIMIT 1`,
		)
		.get(
			session,
			row.turn_id,
			row.call_id,
			start ? 'tool_end' : 'tool_start',
			row.sequence,
		);

	if (!partner) return [row];

	return start ? [row, partner] : [partner, row];
}

function detail_span(row: Row, end: Row) {
	if (row.type === 'request') return request_span(row);

	if (row.type === 'check') return check_span(row);

	return tool_span(
		row.type === 'tool_start' ? row : undefined,
		end.type === 'tool_end' ? end : undefined,
	);
}

// One span of a session by span or event ID. A revert is not a span.
export function span_detail(
	db: Database,
	session_id: string,
	id: number,
	redact: Redact = (text) => text,
): TraceSpanDetail | undefined {
	const row = event_row(db, session_id, id);

	if (!row || row.type === 'revert') return undefined;
	const rows = paired_rows(db, session_id, row);
	const events = rows.map((item) => raw_event(item, redact));
	const last = events.at(-1)!;
	const parsed = v.safeParse(payload_schema, last.payload);
	const stored = parsed.success ? parsed.output : {};

	return {
		...detail_span(rows[0], rows.at(-1)!),
		id,
		workspace: row.workspace,
		events,
		turn_id: row.turn_id,
		turn_ordinal: row.turn_ordinal,
		call_id: last.call_id,
		arguments: stored.arguments ?? stored.command ?? null,
		output: stored.output ?? null,
		stop_reason: stored.stop_reason ?? null,
		response_model: stored.response_model,
		truncated: last.truncated,
	};
}

// A read flushes buffered events so even unfinished calls are visible.
export function trace_reader(
	db: Database,
	flush: () => void,
	redact: Redact,
	active: (where: Where) => string | undefined,
) {
	const revision = db.prepare<{ revision: number }>(
		'SELECT data_version + total_changes() AS revision FROM pragma_data_version',
	);

	return {
		// Buffered starts, local writes and changes committed by other connections.
		revision() {
			flush();

			return revision.get()!.revision;
		},
		// The saved transcript cannot belong to a rewound or superseded run.
		current_request_run(
			workspace: string,
			session: string,
			ordinal: number,
		) {
			return db
				.prepare<{ run: string | null }>(`
				SELECT CASE WHEN type = 'request' THEN turn_id END AS run
				FROM events WHERE workspace = ? AND session_id = ? AND turn_ordinal = ?
				AND (type = 'request' OR (type = 'revert' AND CASE WHEN json_valid(payload_json)
					THEN json_extract(payload_json, '$.kind') = 'rewind' ELSE true END))
				ORDER BY id DESC LIMIT 1`)
				.get(workspace, session, ordinal)?.run;
		},
		trace(
			session_id: string,
			agents?: (workspace: string) => AgentLinks,
		) {
			flush();

			const trace = session_trace(
				db,
				session_id,
				max_trace_events,
				agents,
			);

			if (trace.workspace !== null) {
				const id = active({ session_id, workspace: trace.workspace });

				if (id) trace.active_turn = id;
			}

			return trace;
		},
		span(session_id: string, id: number) {
			flush();

			return span_detail(
				db,
				session_id,
				id,
				redact.snapshot?.() ?? redact,
			);
		},
		event(session_id: string, id: number): TraceRawEvent | undefined {
			flush();
			const row = event_row(db, session_id, id);

			return row && raw_event(row, redact.snapshot?.() ?? redact);
		},
		search_events(session_id: string, query: string) {
			flush();

			return search_events(
				db,
				session_id,
				query,
				max_trace_events,
				redact.snapshot?.() ?? redact,
			);
		},
	};
}
