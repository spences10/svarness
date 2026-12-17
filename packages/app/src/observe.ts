import { redact_text } from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import type { Redact } from '@svarness/observability';
import {
	stored_extension_secrets,
	stored_mcp_tokens,
	stored_sandbox_keys,
	stored_speech_keys,
} from './extensions/credentials.ts';
import type { SessionStores } from './session-services.svelte.ts';

export const known_secrets = (
	live: typeof import('@svarness/model'),
	access: Pick<ModelAccess, 'auth_path'>,
) => [
	...live.stored_secrets(access.auth_path),
	...stored_speech_keys(access.auth_path),
	...stored_sandbox_keys(access.auth_path),
	...stored_mcp_tokens(access.auth_path),
	...stored_extension_secrets(access.auth_path),
];

export function log_redactor(
	live: typeof import('@svarness/model') | undefined,
	access: Pick<ModelAccess, 'auth_path'> | undefined,
	redactions?: () => readonly string[],
): Redact {
	function snapshot() {
		const keys = live && access ? known_secrets(live, access) : [];

		for (const value of redactions?.() ?? []) keys.push(value);

		return (text: string) => redact_text(text, keys).text;
	}

	return Object.assign((text: string) => snapshot()(text), {
		snapshot,
	});
}

export function prune_events(stores: SessionStores) {
	try {
		stores.observability?.prune();
	} catch {}
}

export { observe_model } from '@svarness/observability';
