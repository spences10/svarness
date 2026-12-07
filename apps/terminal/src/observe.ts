import type { ChatMessage, ChatModel } from '@svarness/core';
import { redact_text } from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import type { Redact } from '@svarness/observability';
import { known_secrets } from './live-model';
import type { SessionStores } from './session-services.svelte';

// Masks what the observability log stores. Always on, whatever the
// mask_secrets setting says: the log is kept, not shown to the model. The
// stored keys are read afresh at each call; the offline demo has none.
export const log_redactor =
	(
		live: typeof import('@svarness/model') | undefined,
		access: Pick<ModelAccess, 'auth_path'> | undefined,
	): Redact =>
	(text) =>
		redact_text(
			text,
			live && access ? known_secrets(live, access) : [],
		).text;

// Drops events past the retention limits. Best effort, like the context
// sidecar's purge.
export function prune_events(stores: SessionStores) {
	try {
		stores.observability?.prune();
	} catch {
		/* ignore */
	}
}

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
	{ observability }: Pick<SessionStores, 'observability'>,
	{ workspace, session, messages }: ObservedScope,
): ChatModel {
	if (!observability) return model;

	return {
		...model,
		async reply(input) {
			const where = { workspace, session_id: session() ?? '' };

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
						observability.record(where, turn_ordinal(), event);
						input.on_event(event);
					},
				});
			} finally {
				observability.end_turn();
			}
		},
	};
}
