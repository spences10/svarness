import {
	compact_database,
	database_bytes,
	type Database,
	type DatabaseLocation,
} from '@svarness/sqlite';
import {
	expired_sessions,
	history_counts,
	trim_undo_data,
	type SessionRef,
} from '@svarness/history';
import type { SessionStores } from './session-services.svelte.ts';

// What the app stores and where: for /storage.
export type StorageReport = {
	location: DatabaseLocation;
	// The file and its write-ahead log, in bytes; 0 for an in-memory one.
	bytes: number;
	// How many rows there are of each kind.
	rows: { label: string; count: number }[];
};

export type StorageServices = {
	report(): StorageReport;
	// Rewrites the file without its free space. Throws when another svarness
	// session holds the database for longer than the busy timeout.
	compact(): { before: number; after: number };
};

export function storage_services(
	db: Database,
	location: DatabaseLocation,
	stores: SessionStores,
): StorageServices {
	return {
		report() {
			const history = history_counts(db);
			const telemetry = stores.telemetry.counts();

			return {
				location,
				bytes: database_bytes(db),
				rows: [
					{ label: 'Sessions', count: history.sessions },
					{ label: 'Turns', count: history.turns },
					{ label: 'Messages', count: history.messages },
					{
						label: 'Observability events',
						count: stores.observability?.event_total() ?? 0,
					},
					{ label: 'Model requests', count: telemetry.requests },
					{ label: 'Tool calls', count: telemetry.tools },
					{ label: 'Commands run', count: telemetry.commands },
					{
						label: 'Side requests',
						count: telemetry.side_requests,
					},
				],
			};
		},
		compact: () => compact_database(db),
	};
}

export type SessionRetention = {
	// Days since a session was last saved before it is removed; 0 keeps
	// sessions for ever.
	session_days: number;
	// Days since a session was last saved before its /undo data is dropped;
	// 0 keeps it for as long as the session.
	undo_days: number;
};

// Sessions, with their agents, that are not to be removed: the open one.
export type Spared = readonly SessionRef[];

// Removes the sessions past the retention limit with their turns, messages
// and telemetry, then drops the undo data past its limit. Both limits 0
// removes nothing. The sessions in `keep`, a pinned widget's session and a
// coordinator whose agent was saved inside the window are never removed.
// One transaction: a failure leaves everything as it was.
export function prune_sessions(
	db: Database,
	stores: SessionStores,
	retention: SessionRetention,
	keep: Spared,
	now = Date.now(),
) {
	return db.transaction(() => {
		const doomed = expired_sessions(
			db,
			retention.session_days,
			now,
			keep,
		);

		for (const { workspace, id } of doomed) {
			stores.telemetry.remove_session(workspace, id);
			stores.history.remove(workspace, id);
		}

		return {
			sessions: doomed.length,
			undo: trim_undo_data(db, retention.undo_days, now, keep),
		};
	})();
}

// The start-up prune. Best effort, like the event log's: a failure leaves
// the sessions as they were.
export function prune_old_sessions(
	db: Database,
	stores: SessionStores,
	retention: SessionRetention,
	keep: Spared,
) {
	try {
		prune_sessions(db, stores, retention, keep);
	} catch {
		/* ignore */
	}
}
