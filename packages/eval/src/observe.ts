import { redact_text } from '@svarness/local';
import { stored_secrets } from '@svarness/model';
import type { Redact } from '@svarness/observability';

export const eval_redactor =
	(auth_path: string): Redact =>
	(text) =>
		redact_text(text, stored_secrets(auth_path)).text;
