import type { Redact } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { onTestFinished } from 'vite-plus/test';
import { open_session_stores } from '../open-stores.ts';

export function test_stores({
	database = ':memory:',
	redact = (text) => text,
}: { database?: string; redact?: Redact } = {}) {
	const db = open_database(database);
	// A restart test can close the connection before teardown.
	onTestFinished(() => db[Symbol.dispose]());
	const stores = open_session_stores(db, () => false, redact);

	return { db, ...stores, observability: stores.observability! };
}
