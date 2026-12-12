import { redact_text } from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import type { Redact } from '@svarness/observability';
import type { SessionStores } from './session-services.svelte.ts';

// Mask the log, not the tool output the model reads. The demo has no keys.
export const log_redactor =
	(
		live: typeof import('@svarness/model') | undefined,
		access: Pick<ModelAccess, 'auth_path'> | undefined,
	): Redact =>
	(text) =>
		redact_text(
			text,
			live && access ? live.stored_secrets(access.auth_path) : [],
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
