import type { ReplyEvent } from '@svarness/domain';
import type { Database } from '@svarness/sqlite';
import { apply_schema, read_sql } from '@svarness/sqlite';
import { event_columns, type EventColumns } from './columns.ts';
import { model_history } from './model-history.ts';
import { outcome_recorder } from './outcomes.ts';
import type { Redact } from './payload.ts';
import { observability_queries } from './queries.ts';
import { event_count, pruner } from './retention.ts';
import {
	label_writer,
	row_writer,
	type LoggedEvent,
	type Where,
} from './rows.ts';
import { trace_reader } from './trace.ts';

const observability_schema = read_sql(
	new URL('./schema.sql', import.meta.url),
);

const eval_runs = read_sql(
	new URL('./migrations/002-eval-runs.sql', import.meta.url),
);

const turn_outcomes = read_sql(
	new URL('./migrations/003-turn-outcomes.sql', import.meta.url),
);

const turn_span_times = read_sql(
	new URL('./migrations/004-turn-span-times.sql', import.meta.url),
);

export type { EvalLabel } from './rows.ts';

export { observe_model, type ObservedScope } from './observe.ts';

export { max_error_chars, max_payload_chars } from './payload.ts';

export { percentile } from './queries.ts';

export { matched_response } from './response.ts';

export type { Redact } from './payload.ts';

export {
	model_history_text,
	type ModelHistory,
} from './model-history.ts';

export type ObservabilityStore = ReturnType<
	typeof open_observability
>;

// Events older than this many days are pruned at startup; 0 means no age
// limit.
export const retention_days = 14;

// Only the newest events up to this many are kept.
export const retention_events = 100_000;

// Events held back before a write, when no tool call ends first.
const flush_at = 100;

export type ObservabilityOptions = {
	// Masks secrets in every stored string. Required: nothing is stored
	// unmasked.
	redact: Redact;
	// Called when a write fails. The events of that write are dropped; the
	// reply goes on.
	on_error?: (message: string) => void;
	days?: number;
	events?: number;
	now?: () => number;
};

// The row for an event, or undefined when it is not recorded or cannot be
// made: the reply goes on, and the error is reported.
function recorded_columns(
	event: ReplyEvent,
	redact: Redact,
	now: () => number,
	on_error?: (message: string) => void,
): EventColumns | undefined {
	try {
		return event_columns(event, redact, now());
	} catch (error) {
		on_error?.(
			error instanceof Error ? error.message : String(error),
		);

		return undefined;
	}
}

// The log is best effort: a failed write must not stop the reply.
function log_writer<T>(
	write: (value: T) => void,
	on_error: ObservabilityOptions['on_error'],
) {
	return (value: T) => {
		try {
			write(value);
		} catch (error) {
			on_error?.(
				error instanceof Error ? error.message : String(error),
			);
		}
	};
}

// Keep only masked previews in memory, never a copy of the system prompt in SQLite.
// Limit memory even when many short-lived agent sessions share a store.
export const prompt_preview_limit = 8000;

function prompt_previews(redact: Redact) {
	const previews = new Map<string, string>();
	const capacity = 16;

	return {
		preview_prompt(session: string, prompt: string) {
			previews.delete(session);

			if (!session) return;

			try {
				const preview = redact(prompt).slice(0, prompt_preview_limit);

				if (previews.size >= capacity)
					previews.delete(previews.keys().next().value!);
				previews.set(session, preview);
			} catch {
				// Missing a preview is preferable to leaking the original or blocking the model.
			}
		},
		prompt_preview: (session: string) => previews.get(session),
	};
}

// Coordinator and agent replies can interleave in the same store.
function active_runs() {
	const turns = new Map<
		string,
		{ ordinal: number; id: string; sequence: number }
	>();

	const key = (where: Where) =>
		`${where.workspace}\0${where.session_id}`;

	return {
		current: (where: Where) => turns.get(key(where))?.id,
		next(where: Where, ordinal: number) {
			const session = key(where);
			let turn = turns.get(session);

			if (turn?.ordinal !== ordinal) {
				turn = { ordinal, id: crypto.randomUUID(), sequence: 0 };
				turns.set(session, turn);
			}

			return {
				turn_id: turn.id,
				turn_ordinal: ordinal,
				sequence: turn.sequence++,
			};
		},
		end(where?: Where) {
			if (where) turns.delete(key(where));
			else turns.clear();
		},
	};
}

export function open_observability(
	db: Database,
	{
		redact,
		on_error,
		days = retention_days,
		events = retention_events,
		now = Date.now,
	}: ObservabilityOptions,
) {
	apply_schema(db, 'observability', 4, observability_schema, [
		{ version: 2, sql: eval_runs },
		{ version: 3, sql: turn_outcomes },
		{ version: 4, sql: turn_span_times },
	]);

	const listeners = new Set<(session: string) => void>();

	function changed(session: string) {
		for (const notify of listeners) notify(session);
	}

	const write = log_writer(row_writer(db), on_error);
	const prune = pruner(db, days, events, now);
	let buffer: LoggedEvent[] = [];

	const runs = active_runs();

	function flush() {
		const rows = buffer;
		buffer = [];

		if (rows.length) write(rows);
	}

	const reader = trace_reader(db, flush, redact, runs.current);
	let ended = 0;

	const record_outcome = outcome_recorder(
		db,
		redact,
		now,
		flush,
		on_error,
	);

	return {
		...observability_queries(db),
		model_history: (workspace: string) =>
			model_history(db, workspace, redact.snapshot?.() ?? redact),
		...prompt_previews(redact),
		redact,
		// Only trace events, not streamed text. A reader flushes buffered starts.
		on_trace_change(notify: (session: string) => void) {
			listeners.add(notify);

			return () => listeners.delete(notify);
		},
		// How many events are stored.
		event_total: () => event_count(db),
		// Buffers the event; a finished tool call writes everything held.
		record(where: Where, turn_ordinal: number, event: ReplyEvent) {
			const columns = recorded_columns(event, redact, now, on_error);

			if (!columns) return;
			buffer.push({
				...where,
				...columns,
				...runs.next(where, turn_ordinal),
			});

			if (columns.type === 'tool_end' || buffer.length >= flush_at)
				flush();
			changed(where.session_id);
		},
		flush,
		// Checks and reversions update the original run.
		record_outcome(...args: Parameters<typeof record_outcome>) {
			record_outcome(...args);
			changed(args[0].session_id);
		},
		// Names the session as one attempt of an eval run.
		label_eval_run: log_writer(label_writer(db, now), on_error),
		// The turn is over: write what is held, and start a new run next time.
		// The same ordinal after a rewind is a different run.
		end_turn(where?: Where) {
			flush();

			runs.end(where);
			// The last event may already have been read before the reply ended.
			ended++;

			if (where) changed(where.session_id);
		},
		...reader,
		revision: () => reader.revision() + ended,
		// Drops events past the age or count limit. Returns how many.
		prune,
	};
}
