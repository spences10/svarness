import { redact_text } from '@svarness/local';
import { stored_secrets } from '@svarness/model';
import type { Redact } from '@svarness/observability';

/**
 * Masks what the observability log stores, as the terminal does
 * (`log_redactor` in apps/terminal/src/observe.ts): likely secrets, and
 * the keys in the credential file, read afresh at each call.
 */
export const eval_redactor =
	(auth_path: string): Redact =>
	(text) =>
		redact_text(text, stored_secrets(auth_path)).text;
