import type { SQLTagStore } from 'node:sqlite';
import { init_posts, open_posts } from './posts.ts';
import { everyone, open_db, write } from './store-db.ts';
import type { RoomMember, RoomRecord, RoomStore } from './types.ts';

const schema = `
	CREATE TABLE IF NOT EXISTS rooms (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		coordinator TEXT NOT NULL,
		UNIQUE (coordinator, name),
		FOREIGN KEY (id, coordinator) REFERENCES room_members(room, id)
			DEFERRABLE INITIALLY DEFERRED
	);
	CREATE TABLE IF NOT EXISTS room_members (
		room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
		id TEXT NOT NULL,
		kind TEXT NOT NULL,
		name TEXT NOT NULL,
		workspace TEXT NOT NULL,
		alias TEXT NOT NULL,
		owner TEXT,
		PRIMARY KEY (room, id),
		UNIQUE (room, alias)
	);
	CREATE INDEX IF NOT EXISTS room_members_by_session ON room_members(id, room);
	CREATE TABLE IF NOT EXISTS active_rooms (
		session TEXT PRIMARY KEY,
		room TEXT NOT NULL,
		FOREIGN KEY (room, session) REFERENCES room_members(room, id) ON DELETE CASCADE
	);
`;

type RosterRow = Omit<RoomMember, 'owner'> & {
	owner: string | null;
	room: string;
	title: string;
	coordinator: string;
	selected: string | null;
};

function selection(sql: SQLTagStore, session: string) {
	// Read membership, display order and selection in one snapshot.
	const rows = sql.all`
		SELECT m.*, r.name AS title, r.coordinator, a.room AS selected
		FROM room_members mine JOIN rooms r ON mine.room = r.id
		JOIN room_members m ON m.room = r.id
		LEFT JOIN active_rooms a ON a.session = mine.id AND a.room = r.id
		WHERE mine.id = ${session} ORDER BY r.rowid, m.rowid` as RosterRow[];
	const rooms: RoomRecord[] = [];
	let current: RoomRecord | undefined;
	for (const row of rows) {
		const { room, title, coordinator, selected, owner, ...member } =
			row;
		let record = rooms.at(-1);
		if (record?.id !== room) {
			record = { id: room, name: title, coordinator, members: [] };
			rooms.push(record);
			if (selected !== null) current = record;
		}
		record.members.push(
			owner === null ? member : { ...member, owner },
		);
	}
	return { rooms, current };
}

function add_member(
	sql: SQLTagStore,
	room: string,
	member: RoomMember,
) {
	const { id, kind, name, workspace, alias, owner } = member;
	if (alias === everyone)
		throw new Error(`@${everyone} addresses the whole room.`);
	sql.run`INSERT INTO room_members (room, id, kind, name, workspace, alias, owner)
		VALUES (${room}, ${id}, ${kind}, ${name}, ${workspace}, ${alias}, ${owner ?? null})`;
}

// The caller owns the transaction and decides whether to change selection.
export function insert_room(sql: SQLTagStore, room: RoomRecord) {
	sql.run`INSERT INTO rooms (id, name, coordinator)
		VALUES (${room.id}, ${room.name}, ${room.coordinator})`;
	for (const member of room.members) add_member(sql, room.id, member);
}

export function open_store(
	config_dir: string,
	mask: (text: string) => string,
): RoomStore & { close(): void } {
	const db = open_db(config_dir);
	try {
		write(db, () => {
			db.exec(schema);
			init_posts(db);
		});
		const sql = db.createTagStore();
		const select: RoomStore['select'] = (session, room) => {
			if (room === undefined)
				sql.run`DELETE FROM active_rooms WHERE session = ${session}`;
			else
				sql.run`INSERT INTO active_rooms (session, room) VALUES (${session}, ${room})
					ON CONFLICT (session) DO UPDATE SET room = excluded.room`;
		};
		return {
			...open_posts(sql, mask),
			close: () => db[Symbol.dispose](),
			revision() {
				// data_version sees other connections; total_changes sees ours.
				const row = sql.get`SELECT data_version + total_changes() AS revision
					FROM pragma_data_version`;
				return Number(row!.revision);
			},
			list: (session) => selection(sql, session).rooms,
			selection: (session) => selection(sql, session),
			active(session) {
				const row = sql.get`SELECT room FROM active_rooms WHERE session = ${session}`;
				return row?.room as string | undefined;
			},
			select,
			create(name, member) {
				return write(db, () => {
					const room = {
						id: crypto.randomUUID(),
						name,
						coordinator: member.id,
						members: [member],
					};
					insert_room(sql, room);
					select(member.id, room.id);
					return room;
				});
			},
			invite: (room, member) => add_member(sql, room, member),
			rename(room, name) {
				sql.run`UPDATE rooms SET name = ${name} WHERE id = ${room}`;
			},
			remove(room, member) {
				sql.run`DELETE FROM room_members WHERE room = ${room} AND id = ${member}`;
			},
			delete(room) {
				sql.run`DELETE FROM rooms WHERE id = ${room}`;
			},
		};
	} catch (error) {
		db.close();
		throw error;
	}
}
