// Inlined as text, so the schema ships inside a bundle.
import schema from './schema.sql' with { type: 'text' };
import eval_runs from './migrations/002-eval-runs.sql' with { type: 'text' };
import type { ReplyEvent } from '@svarness/core';
import { apply_schema } from '@svarness/sqlite';
import type { Database } from 'bun:sqlite';
import { event_columns, type EventColumns } from './columns';
import type { Redact } from './payload';
import { observability_queries } from './queries';
import { pruner } from './retention';
import {
	label_writer,
	row_writer,
	type EvalLabel,
	type LoggedEvent,
	type Where,
} from './rows';
import { session_trace, span_detail } from './trace';

export type { EvalLabel } from './rows';

export { observe_model, type ObservedScope } from './observe';

export { max_error_chars, max_payload_chars } from './payload';

export { percentile } from './queries';

export type { Redact } from './payload';

export type ObservabilityStore = ReturnType<
	typeof open_observability
>;

// Events older than this are pruned at startup.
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
	apply_schema(db, 'observability', 2, schema, [
		{ version: 2, sql: eval_runs },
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

	function columns_of(event: ReplyEvent): EventColumns | undefined {
		try {
			return event_columns(event, redact, now());
		} catch (error) {
			on_error?.(
				error instanceof Error ? error.message : String(error),
			);

			return undefined;
		}
	}

	return {
		...observability_queries(db),
		// Buffers the event; a finished tool call writes everything held.
		record(where: Where, turn_ordinal: number, event: ReplyEvent) {
			const columns = columns_of(event);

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
		// A session's trace. Held events are written first, so a turn still
		// running shows what it has done.
		trace(where: Where) {
			flush();

			return session_trace(db, where);
		},
		// One span of that trace, with its arguments and output.
		span(where: Where, id: number) {
			flush();

			return span_detail(db, where, id);
		},
		// Drops events past the age or count limit. Returns how many.
		prune,
	};
}
