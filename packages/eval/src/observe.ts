import { redact_text } from '@svarness/local';
import {
	default_auth_path,
	stored_secrets,
} from '@svarness/model/auth-file';
import { open_observability } from '@svarness/observability';
import { open_database, type Database } from '@svarness/sqlite';
import { resolve } from 'node:path';

export const open_eval_database = (start: string, path?: string) =>
	open_database(
		path && path !== ':memory:' ? resolve(start, path) : path,
	);

export function open_eval_store(
	db: Database,
	auth_path = default_auth_path(),
) {
	return open_observability(db, {
		redact: (text) =>
			redact_text(text, stored_secrets(auth_path)).text,
		on_error: (message) =>
			console.error(`Observability write failed: ${message}`),
	});
}
