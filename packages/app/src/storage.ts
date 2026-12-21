import { day_ms } from '@svarness/domain';
import {
	expired_sessions,
	history_counts,
	trim_undo_data,
	type SessionRef,
} from '@svarness/history';
import {
	compact_database,
	database_bytes,
	type Database,
	type DatabaseLocation,
} from '@svarness/sqlite';
import type { SessionStores } from './session/services.svelte.ts';

export type StorageReport = {
	location: DatabaseLocation;
	bytes: number;
	history: { label: string; value: number }[];
	activity: { label: string; value: number }[];
};

export type StorageServices = {
	report(): StorageReport;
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
				history: [
					{ label: 'Sessions', value: history.sessions },
					{ label: 'Turns', value: history.turns },
					{ label: 'Messages', value: history.messages },
				],
				activity: [
					{
						label: 'Observability events',
						value: stores.observability?.event_total() ?? 0,
					},
					{ label: 'Model requests', value: telemetry.requests },
					{ label: 'Tool calls', value: telemetry.tools },
					{ label: 'Commands run', value: telemetry.commands },
					{
						label: 'Side requests',
						value: telemetry.side_requests,
					},
				],
			};
		},
		compact: () => compact_database(db),
	};
}

export type SessionRetention = {
	session_days: number;
	undo_days: number;
};

export type Spared = readonly SessionRef[];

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
			stores.context.remove_session(workspace, id);
			stores.telemetry.remove_session(workspace, id);
			stores.history.remove(workspace, id);
		}

		return {
			sessions: doomed.length,
			undo: trim_undo_data(db, retention.undo_days, now, keep),
		};
	})();
}

export function prune_at_startup(
	db: Database,
	workspace: string,
	stores: SessionStores,
	retention: SessionRetention,
	keep: Spared,
) {
	try {
		stores.observability?.prune();
	} catch {}

	try {
		stores.context.purge(workspace, 7 * day_ms);
	} catch {}

	try {
		prune_sessions(db, stores, retention, keep);
	} catch {}
}
