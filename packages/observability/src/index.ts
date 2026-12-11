import type { ReplyEvent } from '@svarness/core';
import { apply_schema, read_sql } from '@svarness/sqlite';
import type { Database } from '@svarness/sqlite';
import { event_columns, type EventColumns } from './columns.ts';
import { outcome_recorder } from './outcomes.ts';
import type { Redact } from './payload.ts';
import { observability_queries } from './queries.ts';
import { event_count, pruner } from './retention.ts';
import {
	label_writer,
	row_writer,
	type EvalLabel,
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

export type { Redact } from './payload.ts';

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

	const write_label = label_writer(db, now);

	const write = row_writer(db);
	const prune = pruner(db, days, events, now);
	let buffer: LoggedEvent[] = [];
	// The run of the turn being recorded.
	let turn: { key: string; id: string; sequence: number } | undefined;

	// A log that cannot be written must not stop a reply.
	function flush() {
		const rows = buffer;
		buffer = [];

		if (!rows.length) return;

		try {
			write(rows);
		} catch (error) {
			on_error?.(
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	const record_outcome = outcome_recorder(
		db,
		redact,
		now,
		flush,
		on_error,
	);

	return {
		...observability_queries(db),
		// How many events are stored.
		event_total: () => event_count(db),
		// Buffers the event; a finished tool call writes everything held.
		record(where: Where, turn_ordinal: number, event: ReplyEvent) {
			const columns = recorded_columns(event, redact, now, on_error);

			if (!columns) return;
			const key = `${where.workspace}\0${where.session_id}\0${turn_ordinal}`;

			if (turn?.key !== key)
				turn = { key, id: crypto.randomUUID(), sequence: 0 };
			buffer.push({
				...where,
				...columns,
				turn_id: turn.id,
				turn_ordinal,
				sequence: turn.sequence++,
			});

			if (columns.type === 'tool_end' || buffer.length >= flush_at)
				flush();
		},
		flush,
		// What became of a turn after its reply ended: the check's result, or
		// that it was undone or rewound (see outcome_recorder).
		record_outcome,
		// Names the session as one attempt of an eval run. Labels are not
		// secret: the runner writes them from its own arguments.
		label_eval_run(eval_label: EvalLabel) {
			try {
				write_label(eval_label);
			} catch (error) {
				on_error?.(
					error instanceof Error ? error.message : String(error),
				);
			}
		},
		// The turn is over: write what is held, and start a new run next time.
		// The same ordinal after a rewind is a different run.
		end_turn() {
			flush();
			turn = undefined;
		},
		...trace_reader(db, flush),
		// Drops events past the age or count limit. Returns how many.
		prune,
	};
}
