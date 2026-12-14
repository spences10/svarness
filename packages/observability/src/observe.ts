import type { ChatMessage, ChatModel } from '@svarness/domain';
import type { ObservabilityStore } from './index.ts';
import { response_ranges } from './response.ts';

export type ObservedScope = {
	workspace: string;
	// Fresh conversations handed the same trace (one per strategy role).
	ordinal_offset?: number;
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
	{ workspace, session, messages, ordinal_offset = 0 }: ObservedScope,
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
			const where = { workspace, session_id: session() ?? '' };
			const recorded = response_ranges(messages, store.redact);
			const scripts = new Map<string, number>();

			// Read per event: a steering message adds a user message mid-reply,
			// and telemetry files what follows it under the next ordinal.
			const turn_ordinal = () =>
				ordinal_offset +
				Math.max(
					0,
					messages().filter((m) => m.role === 'user').length - 1,
				);

			try {
				await model.reply({
					...input,
					on_prompt(prompt) {
						if (turn_ordinal() === 0)
							store.preview_prompt(where.session_id, prompt);
						input.on_prompt?.(prompt);
					},
					// Script tools go straight to the trace, never into chat events,
					// transcript cards or the assistant's telemetry.
					trace_script: (parent_call_id) => (name) => {
						const ordinal = scripts.get(parent_call_id);

						if (ordinal === undefined || input.signal.aborted) return;
						const call_id = crypto.randomUUID();
						const started_at = Date.now();

						store.record(where, ordinal, {
							type: 'tool_start',
							call_id,
							name,
							parent_call_id,
						});

						return (is_error) => {
							if (
								!scripts.has(parent_call_id) ||
								input.signal.aborted
							)
								return;
							store.record(where, ordinal, {
								type: 'tool_end',
								call_id,
								name,
								started_at,
								ended_at: Date.now(),
								is_error,
								result_bytes: 0,
							});
						};
					},
					on_event(event) {
						const ordinal = turn_ordinal();

						if (
							event.type === 'tool_start' &&
							event.name === 'codemode'
						)
							scripts.set(event.call_id, ordinal);

						if (event.type === 'tool_end')
							scripts.delete(event.call_id);
						store.record(where, ordinal, recorded(event));
						input.on_event(event);
					},
				});
			} finally {
				scripts.clear();
				store.end_turn(where);
			}
		},
	};
}
