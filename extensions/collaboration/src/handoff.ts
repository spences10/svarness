import { coordinator, everyone, open_db, write } from './store-db.ts';
import { open_store } from './store.ts';
import type { RoomHost, RoomMessaging } from './types.ts';

// The host binds to this ID even if the process exits before import.
function destination(config_dir: string) {
	using db = open_db(config_dir, 'destination.db');
	return write(db, () => {
		db.exec(
			'CREATE TABLE IF NOT EXISTS destination (id TEXT PRIMARY KEY)',
		);
		const sql = db.createTagStore();
		const saved = sql.get`SELECT id FROM destination`;
		if (saved) return saved.id as string;
		const id = crypto.randomUUID();
		sql.run`INSERT INTO destination VALUES (${id})`;
		return id;
	});
}

export function connect_rooms(
	config_dir: string,
	messaging: RoomMessaging,
): { host: RoomHost; close?: () => void } {
	const { handoff, redact } = messaging;
	// Older hosts still own both persistence and masking. Never fall back
	// here after attempting a handoff: the source may already be sealed.
	let local: ReturnType<typeof open_store> | undefined;
	if (handoff && redact) {
		const id = destination(config_dir);
		local = open_store(config_dir, redact, () => handoff(id));
	}
	// Only Collaboration wrote the plan metadata in the old channel store.
	const store =
		local ?? (messaging.store as RoomHost['store'] | undefined);
	if (!store)
		throw new Error('Update svarness to import room history.');

	// Copy only the transport: spreading messaging opens its legacy store.
	const host: RoomHost = {
		store,
		coordinator,
		everyone,
		self: messaging.self,
		retain: messaging.retain,
		agents: messaging.agents,
		peers: messaging.peers,
		lifetime: messaging.lifetime,
		deliver: messaging.deliver,
		record: messaging.record,
		notify: messaging.notify,
	};
	return { host, close: local?.close };
}
