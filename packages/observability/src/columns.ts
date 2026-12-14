import type { ReplyEvent } from '@svarness/domain';
import {
	clip,
	max_error_chars,
	stored_payload,
	type Redact,
} from './payload.ts';

// An event as the row stores it, before its place in the log is known.
export type EventColumns = {
	ts: number;
	type: 'tool_start' | 'tool_end' | 'request' | 'check' | 'revert';
	provider: string | null;
	model: string | null;
	payload_json: string;
	truncated: 0 | 1;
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

export const no_values: Omit<
	EventColumns,
	'ts' | 'type' | 'payload_json'
> = {
	provider: null,
	model: null,
	truncated: 0,
	call_id: null,
	tool_name: null,
	is_error: null,
	error_text: null,
	exit_code: null,
	duration_ms: null,
	input_tokens: null,
	output_tokens: null,
	cache_read_tokens: null,
	cache_write_tokens: null,
	cost_usd: null,
};

// run_command's result starts with "Exit code N." (packages/core/src/command-run.ts).
const exit_line = /(?:^|\n)Exit code (-?\d+)\./;

// The name of the shell tool, as in packages/model/src/tools/command.ts.
const exit_code_tool = 'run_command';

function exit_code(name: string, output: string) {
	if (name !== exit_code_tool) return null;
	const found = exit_line.exec(output);

	return found ? Number(found[1]) : null;
}

// The row for an event, or undefined for one that is not recorded: text,
// thinking and skill markers are the reply itself, which history keeps.
export function event_columns(
	event: ReplyEvent,
	mask: Redact,
	now = Date.now(),
): EventColumns | undefined {
	if (event.type === 'tool_start') {
		const payload = stored_payload(
			{ name: event.name, parent_call_id: event.parent_call_id },
			undefined,
			undefined,
			mask,
		);

		return {
			...no_values,
			ts: now,
			type: 'tool_start',
			payload_json: payload.json,
			call_id: event.call_id,
			tool_name: event.name,
		};
	}

	if (event.type === 'tool_end') {
		const { type: _, detail, ...record } = event;
		// Metadata-only script calls need no credential-file read.
		const redact = detail ? (mask.snapshot?.() ?? mask) : mask;

		const payload = stored_payload(
			record,
			detail?.arguments,
			detail?.output,
			redact,
		);

		return {
			...no_values,
			ts: record.ended_at,
			type: 'tool_end',
			payload_json: payload.json,
			truncated: payload.truncated ? 1 : 0,
			call_id: record.call_id,
			tool_name: record.name,
			is_error: record.is_error ? 1 : 0,
			error_text:
				record.is_error && detail
					? clip(redact(detail.output), max_error_chars)
					: null,
			exit_code: detail
				? exit_code(record.name, detail.output)
				: null,
			duration_ms: record.ended_at - record.started_at,
		};
	}

	if (event.type !== 'request') return;
	const redact = mask.snapshot?.() ?? mask;
	const { type: _, ...record } = event;
	const provider = record.provider && redact(record.provider);
	const model = record.model && redact(record.model);

	const error =
		record.error && clip(redact(record.error), max_error_chars);

	const response_model =
		record.response_model &&
		redact(record.response_model).slice(0, 500);

	const payload = stored_payload(
		{ ...record, provider, model, response_model, error },
		undefined,
		undefined,
		redact,
	);

	return {
		...no_values,
		ts: record.ended_at,
		type: 'request',
		provider: provider ?? null,
		model: model ?? null,
		payload_json: payload.json,
		is_error: record.error ? 1 : 0,
		error_text: error ?? null,
		duration_ms: record.ended_at - record.started_at,
		input_tokens: record.input_tokens,
		output_tokens: record.output_tokens,
		cache_read_tokens: record.cache_read_tokens,
		cache_write_tokens: record.cache_write_tokens,
		cost_usd: record.cost_usd,
	};
}
