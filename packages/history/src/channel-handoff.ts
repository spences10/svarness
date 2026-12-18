import type { ChannelSnapshot } from '@svarness/domain';
import { apply_schema, type Database } from '@svarness/sqlite';
import { plan_schema, read_channel_snapshot } from './channels.ts';

const handoff_schema = `CREATE TABLE channel_handoff (
	source TEXT PRIMARY KEY,
	destination TEXT NOT NULL
);`;

// The version check stops new connections, not already prepared writers.
const legacy_tables = [
	'rooms',
	'room_members',
	'active_rooms',
	'room_posts',
	'room_deliveries',
];

// A dispatch started before migration can still report its outcome.
const late_settlement = `WHEN NOT (
	OLD.state = 'claimed' AND NEW.state IN ('pending', 'queued', 'delivered', 'failed')
	AND NEW.post = OLD.post AND NEW.recipient = OLD.recipient AND NEW.rowid = OLD.rowid
)`;

const migration_guards = legacy_tables
	.flatMap((table) =>
		['INSERT', 'UPDATE', 'DELETE'].map((operation) => {
			const settle =
				table === 'room_deliveries' && operation === 'UPDATE';

			return `CREATE TRIGGER migrated_${table}_${operation}
				BEFORE ${operation} ON ${table} ${settle ? late_settlement : ''}
				BEGIN SELECT RAISE(ABORT, 'Channel history has migrated.'); END;`;
		}),
	)
	.join('\n');

export function handoff_channels(
	db: Database,
	destination: string,
): ChannelSnapshot {
	if (!destination.trim())
		throw new Error('Channel handoff needs a nonblank destination.');

	return db.transaction((): ChannelSnapshot => {
		const legacy = db
			.prepare(
				"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'rooms'",
			)
			.get();

		const upgrade = handoff_schema + migration_guards;
		const initial = legacy ? upgrade : handoff_schema;

		apply_schema(db, 'collaboration', 3, initial, [
			{ version: 2, sql: plan_schema },
			{ version: 3, sql: upgrade },
		]);

		const owner = db
			.prepare<{ source: string; destination: string }>(
				'SELECT source, destination FROM channel_handoff',
			)
			.get();

		if (owner && owner.destination !== destination)
			throw new Error(
				'Channel history was migrated to a different destination.',
			);

		const source = owner?.source ?? crypto.randomUUID();

		if (!owner)
			db.prepare(
				'INSERT INTO channel_handoff (source, destination) VALUES (?, ?)',
			).run(source, destination);

		return {
			format: 1,
			source,
			...(legacy
				? read_channel_snapshot(db)
				: { rooms: [], selections: [], posts: [], deliveries: [] }),
		};
	}, 'immediate')();
}
