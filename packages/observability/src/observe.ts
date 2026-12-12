import type { ChatMessage, ChatModel } from '@svarness/core';
import type { ObservabilityStore } from './index.ts';

export type ObservedScope = {
	workspace: string;
	// The session a reply belongs to.
	session: () => string | undefined;
	// The conversation as the reply starts, the new user message included.
	messages: () => readonly ChatMessage[];
};

// The model with every reply's events also going to the log. The turn
// ordinal is the one telemetry is keyed by: the user messages so far,
// minus one, read at each event. The turn ends when the reply does.
export function observe_model(
	model: ChatModel,
	{ observability: store }: { observability?: ObservabilityStore },
	{ workspace, session, messages }: ObservedScope,
): ChatModel {
	if (!store) return model;

	return {
		...model,
		outcome(turn_ordinal, outcome) {
			store.record_outcome(
				{ workspace, session_id: session() ?? '' },
				turn_ordinal,
				outcome,
			);
			model.outcome?.(turn_ordinal, outcome);
		},
		async reply(input) {
			const record = store.reply_recorder({
				workspace,
				session_id: session() ?? '',
			});

			// Read per event: a steering message adds a user message mid-reply,
			// and telemetry files what follows it under the next ordinal.
			const turn_ordinal = () =>
				Math.max(
					0,
					messages().filter((m) => m.role === 'user').length - 1,
				);

			try {
				await model.reply({
					...input,
					on_event(event) {
						record(turn_ordinal(), event);
						input.on_event(event);
					},
				});
			} finally {
				store.flush();
			}
		},
	};
}
