import type {
	DatabaseSync,
	SQLOutputValue,
	SQLTagStore,
} from 'node:sqlite';
import type { ChannelOutcome } from 'svarness';
import { everyone, write } from './store-db.ts';
import type { RoomPost, RoomStore } from './types.ts';

export function init_posts(db: DatabaseSync) {
	db.exec(`
		CREATE TABLE IF NOT EXISTS room_posts (
			id TEXT PRIMARY KEY,
			room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
			sender TEXT NOT NULL,
			author TEXT NOT NULL,
			target TEXT NOT NULL,
			text TEXT NOT NULL,
			time INTEGER NOT NULL,
			reply_to TEXT,
			plan_json TEXT
		);
		CREATE INDEX IF NOT EXISTS room_posts_by_room ON room_posts(room);
		CREATE TABLE IF NOT EXISTS room_deliveries (
			post TEXT NOT NULL REFERENCES room_posts(id) ON DELETE CASCADE,
			recipient TEXT NOT NULL,
			state TEXT NOT NULL,
			PRIMARY KEY (post, recipient)
		);
		CREATE INDEX IF NOT EXISTS room_inbox ON room_deliveries(recipient, state);
		CREATE TRIGGER IF NOT EXISTS cancel_room_deliveries AFTER DELETE ON room_members
		BEGIN
			DELETE FROM room_deliveries
			WHERE recipient = OLD.id AND state IN ('pending', 'claimed')
			AND post IN (SELECT id FROM room_posts WHERE room = OLD.room);
		END;
	`);
}

type PostRow = Omit<RoomPost, 'reply_to' | 'metadata'> & {
	reply_to: string | null;
	plan_json: string | null;
};

function read_post(row: Record<string, SQLOutputValue>): RoomPost {
	const { reply_to, plan_json, ...post } = row as PostRow;
	return {
		...post,
		...(reply_to && { reply_to }),
		...(plan_json && { metadata: JSON.parse(plan_json) }),
	};
}

function post_writer(
	sql: SQLTagStore,
	mask: (text: string) => string,
): RoomStore['post'] {
	const member = (room: string, id: string) =>
		sql.get`SELECT alias FROM room_members WHERE room = ${room} AND id = ${id}`;

	return (room, sender, address, text, recipients, options = {}) =>
		write(sql.db, () => {
			const { reply_to, online, update } = options;
			const author = member(room, sender)?.alias;
			if (!author) throw new Error('Sender is not in this room.');
			if (
				reply_to !== undefined &&
				!sql.get`SELECT 1 FROM room_posts WHERE room = ${room} AND id = ${reply_to}`
			)
				throw new Error('Reply must be to a post in this room.');
			if (update) {
				const latest = sql.get`SELECT id FROM room_posts
					WHERE room = ${room} AND plan_json IS NOT NULL ORDER BY rowid DESC LIMIT 1`;
				if (latest?.id !== update.base)
					throw new Error(
						'The shared data changed. Reopen it before editing.',
					);
			}

			const target = address.replace(/^@/, '');
			const direct = !update && target !== everyone;
			const ids = new Set(recipients);
			if (direct && ids.size !== 1)
				throw new Error(`Expected one recipient for @${target}.`);
			for (const id of ids) {
				const recipient = member(room, id);
				if (!recipient || (direct && recipient.alias !== target))
					throw new Error(
						'Room membership changed. Check the recipients.',
					);
			}

			const plan = update ? JSON.stringify(update.change) : null;
			const row = sql.get`INSERT INTO room_posts
				(id, room, sender, author, target, text, time, reply_to, plan_json)
				VALUES (${crypto.randomUUID()}, ${room}, ${sender}, ${author}, ${target},
					${mask(text)}, ${Date.now()}, ${reply_to ?? null}, ${plan}) RETURNING *`!;
			for (const id of ids) {
				const state = online?.has(id) ? 'claimed' : 'pending';
				sql.run`INSERT INTO room_deliveries (post, recipient, state)
					VALUES (${row.id}, ${id}, ${state})`;
			}
			return read_post(row);
		});
}

type Posts = Pick<
	RoomStore,
	| 'post'
	| 'history'
	| 'lookup'
	| 'outcomes'
	| 'room_outcomes'
	| 'pending'
	| 'claim'
	| 'settle'
>;

export function open_posts(
	sql: SQLTagStore,
	mask: (text: string) => string,
): Posts {
	return {
		post: post_writer(sql, mask),
		history(room) {
			return sql.all`SELECT * FROM room_posts WHERE room = ${room} ORDER BY rowid`.map(
				read_post,
			);
		},
		lookup(session, post) {
			const row = sql.get`SELECT p.* FROM room_posts p
				JOIN room_members m ON p.room = m.room
				WHERE m.id = ${session} AND p.id = ${post}`;
			return row && read_post(row);
		},
		outcomes(post) {
			return sql.all`SELECT recipient, state FROM room_deliveries
				WHERE post = ${post} ORDER BY rowid` as ChannelOutcome[];
		},
		room_outcomes(room) {
			const rows = sql.all`SELECT d.* FROM room_deliveries d
				JOIN room_posts p ON p.id = d.post
				WHERE p.room = ${room} ORDER BY d.rowid` as (ChannelOutcome & {
				post: string;
			})[];
			return Map.groupBy(rows, (row) => row.post);
		},
		pending(recipient) {
			return sql.all`SELECT p.* FROM room_deliveries d
				JOIN room_posts p ON d.post = p.id
				WHERE d.recipient = ${recipient} AND d.state = 'pending'
				ORDER BY p.rowid`.map(read_post);
		},
		claim(recipient, post) {
			const result = sql.run`UPDATE room_deliveries SET state = 'claimed'
				WHERE recipient = ${recipient} AND post = ${post} AND state = 'pending'`;
			return result.changes === 1;
		},
		settle(recipient, post, outcome) {
			sql.run`UPDATE room_deliveries SET state = ${outcome}
				WHERE recipient = ${recipient} AND post = ${post} AND state = 'claimed'`;
		},
	};
}
