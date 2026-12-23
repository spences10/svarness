import {
	empty_request_usage,
	max_output_chars,
	max_script_chars,
	type ChatMessage,
	type ReplyEvent,
	type ToolDetail,
	type TraceUsage,
} from '@svarness/domain';
import { append_command } from '../command-run.ts';
import type { Conversation } from '../conversation.svelte.ts';
import { record_read } from '../markers.ts';
import { append_thinking, end_thinking } from '../thinking-time.ts';

export function request_totals(requests: readonly TraceUsage[]) {
	const totals = empty_request_usage();

	for (const r of requests) {
		totals.input_tokens += r.input_tokens ?? 0;
		totals.output_tokens += r.output_tokens ?? 0;
		totals.cache_read_tokens += r.cache_read_tokens ?? 0;
		totals.cache_write_tokens += r.cache_write_tokens ?? 0;
		totals.cost_usd += r.cost_usd ?? 0;
	}

	return { rounds: requests.length, ...totals };
}

export function record_reply_event(
	chat: Conversation,
	reply: ChatMessage,
	event: ReplyEvent,
) {
	if (event.type === 'thinking' || event.type === 'text')
		chat.activity = undefined;

	if (event.type === 'thinking')
		return append_thinking(reply, event.delta);
	end_thinking(reply);

	if (event.type === 'thinking_end') return;

	if (event.type === 'text') reply.text += event.delta;
	else if (event.type === 'tool_start')
		chat.activity = { name: event.name, started_at: Date.now() };
	else if (
		event.type === 'skill' ||
		event.type === 'read' ||
		event.type === 'tool_images'
	)
		record_read(reply, event);
	else record_telemetry(reply, event, chat.redact);

	if (event.type === 'tool_end') chat.activity = undefined;
}

function tool_display(
	detail: ToolDetail,
	redact: (text: string) => string,
) {
	try {
		return {
			...(detail.label && { command: redact(detail.label) }),
			script:
				detail.script &&
				redact(detail.script).slice(0, max_script_chars),
			output: redact(detail.output).slice(0, max_output_chars),
		};
	} catch {
		return { output: 'Tool details unavailable.' };
	}
}

function record_telemetry(
	reply: ChatMessage,
	event: Extract<ReplyEvent, { type: 'request' | 'tool_end' }>,
	redact: (text: string) => string = (text) => text,
) {
	reply.telemetry ??= { requests: [], tools: [] };

	if (event.type === 'request') {
		const { type: _, ...record } = event;
		reply.telemetry.requests.push(record);

		return;
	}

	const { type: _, detail, ...record } = event;
	reply.telemetry.tools.push(record);

	if (detail && (record.name === 'codemode' || detail.expandable))
		append_command(reply, {
			command: record.name,
			tool: record.name,
			cwd: '',
			status: 'done',
			exit_code: record.is_error ? 1 : 0,
			started_at: record.started_at,
			ended_at: record.ended_at,
			...tool_display(detail, redact),
		});
}
