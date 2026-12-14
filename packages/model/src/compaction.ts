import {
	contentText,
	uuidv7,
	type Api,
	type AssistantMessage,
	type Model,
} from '@earendil-works/pi-ai';
import { last_compaction } from '@svarness/core';
import type {
	CompactionPlan,
	CompactionPlanInput,
	SummarizeInput,
} from '@svarness/domain';
import type { ModelAccess } from './access.ts';
import { replay, replay_message } from './protocol.ts';
import {
	failed_request,
	finished_request,
} from './request-events.ts';
import { summary_context } from './summary-prompt.ts';
import { content_tokens, text_tokens } from './token-estimates.ts';

// Only for estimates: replayed text does not depend on the model.
const any_model = {
	api: 'unknown',
	provider: 'unknown',
	id: 'unknown',
};

export function compaction_plan({
	messages,
	settings,
	used,
	window,
	force,
}: CompactionPlanInput): CompactionPlan | undefined {
	const reserve = settings.reserve_tokens ?? 16_384;
	const keep = settings.keep_recent_tokens ?? 20_000;

	if (
		!force &&
		(!settings.enabled ||
			!used ||
			!window ||
			used <= window - reserve)
	)
		return undefined;

	const from = Math.max(0, last_compaction(messages));
	let total = text_tokens(messages[from]?.compaction?.summary ?? '');
	let turn = { at: from, tokens_removed: total };
	const cuts = [];

	// Track each provider message's end and the start of its whole turn.
	// A tool result counts towards the budget but cannot begin a kept range.
	for (let at = from; at < messages.length; at++) {
		if (messages[at].role === 'user')
			turn = { at, tokens_removed: total };

		for (const part of replay_message(messages[at], any_model)) {
			total += content_tokens(part.content);

			if (part.role !== 'toolResult') cuts.push({ end: total, turn });
		}
	}

	// When the budget lands inside a result, use the next eligible message
	// (or the final call if there isn't one), then keep its turn intact.
	const boundary = total - Math.max(1, keep);
	const cut = cuts.find(({ end }) => end > boundary) ?? cuts.at(-1);

	if (!cut || cut.turn.at <= from) return undefined;

	return { from, ...cut.turn, tokens_before: used ?? total };
}

// A summary is one separate request without reasoning or prompt caching.
// Provider errors may hold prompt data, so they are not passed on.
export async function summarize_turns(
	models: Pick<ModelAccess, 'stream'>,
	chosen: Model<Api>,
	{ messages, previous, focus, signal, record }: SummarizeInput,
): Promise<{ summary: string; tokens: number }> {
	const started_at = Date.now();
	let reply: AssistantMessage;

	try {
		const context = summary_context(
			replay(messages, chosen),
			previous,
			focus,
		);

		reply = await models
			.stream(chosen, context, {
				signal,
				cacheRetention: 'none',
				sessionId: uuidv7(),
			})
			.result();

		signal.throwIfAborted();

		if (
			reply.stopReason !== 'stop' ||
			reply.content.some((block) => block.type === 'toolCall')
		)
			throw new Error('Incomplete summary.');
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

	const { type: _, ...finished } = finished_request(
		{
			...reply,
			provider: chosen.provider,
			model: chosen.id,
			context_window: chosen.contextWindow,
		},
		started_at,
	);

	record?.(finished);
	const summary = contentText(reply.content).trim();

	if (!summary) throw new Error('The model wrote an empty summary.');

	return { summary, tokens: text_tokens(summary) };
}
