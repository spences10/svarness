import {
	last_request,
	request_context,
	type Conversation,
	type DashboardContext,
	type SessionTrace,
	type TraceSpan,
} from '@svarness/core';
import { clean_title } from '@svarness/history';
import {
	max_error_chars,
	prompt_preview_limit,
} from '@svarness/observability';
import { thinking_levels } from './model-catalog.ts';
import type { SessionStores } from './session-services.svelte.ts';

const span_input = (span: TraceSpan) =>
	(span.input_tokens ?? 0) +
	(span.cache_read_tokens ?? 0) +
	(span.cache_write_tokens ?? 0);

// A resumed conversation has no in-memory telemetry. Use one successful
// request from the retained runs, not the session's cumulative totals.
function retained_request(trace: SessionTrace) {
	const span = trace.prompts
		.flatMap((prompt) => prompt.runs)
		.filter((run) => run.reverted !== 'rewind')
		.flatMap((run) => run.spans)
		.findLast(
			(s) => s.kind === 'request' && !s.failed && span_input(s) > 0,
		);

	if (!span || span.ended_at === null) return;

	return {
		provider: span.provider,
		model: span.model,
		used: span_input(span),
		window: span.context_window,
		timestamp: span.ended_at,
	};
}

function live_request(chat: Pick<Conversation, 'messages'>) {
	const request = last_request(chat.messages);

	if (!request) return;

	return {
		provider: request.provider,
		model: request.model,
		used: request_context(request),
		window: request.context_window,
		timestamp: request.ended_at,
	};
}

export function dashboard_context(
	chat: Pick<Conversation, 'messages'>,
	{ history, observability, session_model }: SessionStores,
	workspace: string,
	id: string,
	selected = id,
): DashboardContext | undefined {
	if (!observability) return;
	const current = selected === id;
	const live = current ? live_request(chat) : undefined;
	const trace = live ? undefined : observability.trace(selected);
	const root = current ? workspace : trace?.workspace;

	// Do not open arbitrary history by ID after its log has expired.
	if (!root) return;
	const title = history.title(root, selected);
	const request = live ?? (trace && retained_request(trace));

	const model =
		(current && session_model?.value) ||
		history.selection.load(root, selected);

	const { prompt, compaction } = current
		? {
				prompt: chat.messages.find((m) => m.role === 'user')?.text,
				compaction: chat.messages.findLast((m) => m.compaction)
					?.compaction,
			}
		: history.prompt_context(root, selected);

	const estimated =
		compaction && compaction.created_at >= (request?.timestamp ?? 0);

	const used = estimated ? compaction.tokens_after : request?.used;

	const timestamp = estimated
		? compaction.created_at
		: request?.timestamp;

	const window =
		request?.window && request.window > 0
			? request.window
			: undefined;

	try {
		const redact =
			observability.redact.snapshot?.() ?? observability.redact;

		const label = (value?: string | null) =>
			value ? redact(value).slice(0, max_error_chars) : undefined;

		// Redact before clipping. A derived title may cut through a key.
		const masked = prompt && redact(prompt);

		const name =
			title && title.source !== 'derived'
				? redact(title.title)
				: masked;

		return {
			workspace: redact(root).slice(0, max_error_chars),
			title: name ? clean_title(name) : undefined,
			provider: label(model?.provider || request?.provider),
			model: label(model?.model || request?.model),
			reasoning: thinking_levels.find(
				(level) => level.value === model?.thinking,
			)?.value,
			prompt: masked?.slice(0, prompt_preview_limit),
			system_preview: observability.prompt_preview(selected),
			truncated: !!masked && masked.length > prompt_preview_limit,
			used,
			window,
			percent:
				window && used !== undefined
					? Math.round((used / window) * 1_000) / 10
					: undefined,
			timestamp,
			estimated,
		};
	} catch {
		// A redaction failure must not expose the prompt or the error text.
		return undefined;
	}
}
