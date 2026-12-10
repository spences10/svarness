import { redact_text } from '@svarness/local';
import { stored_mcp_tokens } from '@svarness/mcp';
import type { ModelAccess } from '@svarness/model';
import type { Redact } from '@svarness/observability';
import { stored_sandbox_keys } from '@svarness/sandbox';
import { talk_keys } from '@svarness/talk';
import type { SessionStores } from './session-services.svelte.ts';

// The keys stored for models, talk, sandboxes and MCP sign-ins, read
// afresh at each use.
export const known_secrets = (
	live: typeof import('@svarness/model'),
	access: Pick<ModelAccess, 'auth_path'>,
) => [
	...live.stored_secrets(access.auth_path),
	...talk_keys(access.auth_path),
	...stored_sandbox_keys(access.auth_path),
	...stored_mcp_tokens(access.auth_path),
];

// Masks what the observability log stores: the log is kept on disk, so
// likely secrets and the stored keys are left out of it. The model still
// reads tool output as it is. The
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

// Recording the model's events moved to packages/observability.
export { observe_model } from '@svarness/observability';
