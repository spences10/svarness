// Compaction with Pi's functions: when it is due (shouldCompact), where to
// cut (findCutPoint) and the summary (generateSummaryWithUsage).
import type {
	Api,
	AssistantMessage,
	Model,
} from '@earendil-works/pi-ai';
import {
	DEFAULT_COMPACTION_SETTINGS,
	estimateTokens,
	findCutPoint,
	generateSummaryWithUsage,
	shouldCompact,
	type SessionMessageEntry,
} from '@earendil-works/pi-coding-agent';
import type {
	CompactionPlan,
	CompactionPlanInput,
	SummarizeInput,
} from '@svarness/core';
import type { ModelAccess } from './access.ts';
import { replay, replay_message } from './protocol.ts';
import {
	failed_request,
	finished_request,
} from './request-events.ts';

// Only for estimates: replayed text does not depend on the model.
const any_model = {
	api: 'unknown',
	provider: 'unknown',
	id: 'unknown',
};

const text_tokens = (text: string) =>
	estimateTokens({ role: 'user', content: text, timestamp: 0 });

// Where to compact. Undefined when it is not due (unless forced), or the
// kept turns already reach back to the last compaction. The cut is always
// at a user message, so a turn is never split and a tool call never leaves
// its result.
export function compaction_plan({
	messages,
	settings,
	used,
	window,
	force,
}: CompactionPlanInput): CompactionPlan | undefined {
	const pi_settings = {
		enabled: settings.enabled,
		reserveTokens:
			settings.reserve_tokens ??
			DEFAULT_COMPACTION_SETTINGS.reserveTokens,
		keepRecentTokens:
			settings.keep_recent_tokens ??
			DEFAULT_COMPACTION_SETTINGS.keepRecentTokens,
	};

	if (
		!force &&
		!(used && window && shouldCompact(used, window, pi_settings))
	)
		return undefined;

	const from = Math.max(
		0,
		messages.findLastIndex((m) => m.compaction),
	);

	// Pi cuts between individual provider messages. A single transcript
	// reply can span many of those, so retain its original index.
	const entries: (SessionMessageEntry & { source: number })[] = [];

	for (let source = from; source < messages.length; source++) {
		for (const message of replay_message(
			messages[source],
			any_model,
		)) {
			const i = entries.length;
			entries.push({
				type: 'message',
				id: String(i),
				parentId: i ? String(i - 1) : null,
				timestamp: '',
				message,
				source,
			});
		}
	}

	const cut = findCutPoint(
		entries,
		0,
		entries.length,
		pi_settings.keepRecentTokens,
	);

	const kept = cut.isSplitTurn
		? cut.turnStartIndex
		: cut.firstKeptEntryIndex;

	const at = entries[kept]?.source;

	if (at === undefined || at <= from || messages[at].role !== 'user')
		return undefined;

	const estimate = (end: number) =>
		entries
			.slice(0, end)
			.reduce((n, e) => n + estimateTokens(e.message), 0);

	const previous = messages[from].compaction;
	const summary = previous ? text_tokens(previous.summary) : 0;

	return {
		from,
		at,
		tokens_before: used ?? summary + estimate(entries.length),
		tokens_removed: summary + estimate(kept),
	};
}

// The usage Pi reports, as the record of one finished request.
const summary_request = (
	chosen: Model<Api>,
	usage: AssistantMessage['usage'],
	started_at: number,
) => {
	const { type: _, ...record } = finished_request(
		{
			role: 'assistant',
			content: [],
			api: chosen.api,
			provider: chosen.provider,
			model: chosen.id,
			usage,
			stopReason: 'stop',
			timestamp: Date.now(),
			context_window: chosen.contextWindow,
		},
		started_at,
	);

	return record;
};

// A summary from the chosen model, with no thinking, recorded however it
// ended. Provider errors may hold prompt data, so they are not passed on.
export async function summarize_turns(
	models: Pick<ModelAccess, 'stream'>,
	chosen: Model<Api>,
	{ messages, previous, focus, signal, record }: SummarizeInput,
): Promise<{ summary: string; tokens: number }> {
	const started_at = Date.now();
	let result: Awaited<ReturnType<typeof generateSummaryWithUsage>>;

	try {
		result = await generateSummaryWithUsage(
			replay(messages, chosen),
			chosen,
			undefined,
			undefined,
			undefined,
			signal,
			focus,
			previous,
			undefined,
			(model, context, options) =>
				models.stream(model, context, options ?? {}),
		);
	} catch {
		const { type: _, ...failed } = failed_request(
			started_at,
			signal.aborted,
		);

		record?.(failed);
		signal.throwIfAborted();

		throw new Error(
			'The summary request failed. Check your connection, login, model access and quota.',
		);
	}

	record?.(summary_request(chosen, result.usage, started_at));
	const summary = result.text.trim();

	if (!summary) throw new Error('The model wrote an empty summary.');

	return { summary, tokens: text_tokens(summary) };
}
