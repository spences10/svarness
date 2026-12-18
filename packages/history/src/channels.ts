import {
	apply_schema,
	revision_reader,
	type Database,
} from '@svarness/sqlite';
import {
	everyone,
	type ChannelMember,
	type ChannelPost,
	type ChannelRecord,
	type ChannelOutcome,
	type ChannelSnapshot,
	type ExtensionChannels,
} from '@svarness/domain';

const schema = `
	CREATE TABLE rooms (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		coordinator TEXT NOT NULL,
		UNIQUE (coordinator, name)
	);
	CREATE TABLE room_members (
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
	CREATE INDEX room_members_by_session ON room_members(id, room);
	CREATE TABLE active_rooms (
		session TEXT PRIMARY KEY,
		room TEXT NOT NULL,
		FOREIGN KEY (room, session) REFERENCES room_members(room, id) ON DELETE CASCADE
	);
	CREATE TABLE room_posts (
		id TEXT PRIMARY KEY,
		room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
		sender TEXT NOT NULL,
		author TEXT NOT NULL,
		target TEXT NOT NULL,
		text TEXT NOT NULL,
		time INTEGER NOT NULL,
		reply_to TEXT
	);
	CREATE INDEX room_posts_by_room ON room_posts(room);
	CREATE TABLE room_deliveries (
		post TEXT NOT NULL REFERENCES room_posts(id) ON DELETE CASCADE,
		recipient TEXT NOT NULL,
		state TEXT NOT NULL,
		PRIMARY KEY (post, recipient)
	);
	CREATE INDEX room_inbox ON room_deliveries(recipient, state);
`;

export const plan_schema =
	'ALTER TABLE room_posts ADD COLUMN plan_json TEXT;';

type RoomRow = Omit<ChannelRecord, 'members'>;

type MemberRow = Omit<ChannelMember, 'owner'> & {
	owner: string | null;
};

type PostRow = Omit<ChannelPost, 'reply_to' | 'metadata'> & {
	plan_json: string | null;
	reply_to: string | null;
};

function read_member({ owner, ...member }: MemberRow): ChannelMember {
	return owner === null ? member : { ...member, owner };
}

function read_post({
	reply_to,
	plan_json,
	...post
}: PostRow): ChannelPost {
	return {
		...post,
		...(reply_to !== null && { reply_to }),
		...(plan_json !== null && { metadata: JSON.parse(plan_json) }),
	};
}

export function read_channel_snapshot(
	db: Database,
): Omit<ChannelSnapshot, 'format' | 'source'> {
	const rooms = new Map<string, ChannelRecord>();

	const records = db.prepare<RoomRow>(
		'SELECT * FROM rooms ORDER BY rowid',
	);

	const members = db.prepare<MemberRow & { room: string }>(
		'SELECT * FROM room_members ORDER BY rowid',
	);

	for (const room of records.all())
		rooms.set(room.id, { ...room, members: [] });

	for (const { room, ...member } of members.all())
		rooms.get(room)!.members.push(read_member(member));

	return {
		rooms: [...rooms.values()],
		selections: db
			.prepare<ChannelSnapshot['selections'][number]>(
				'SELECT * FROM active_rooms ORDER BY rowid',
			)
			.all(),
		posts: db
			.prepare<PostRow>('SELECT * FROM room_posts ORDER BY rowid')
			.all()
			.map(read_post),
		deliveries: db
			.prepare<ChannelSnapshot['deliveries'][number]>(
				'SELECT * FROM room_deliveries ORDER BY rowid',
			)
			.all(),
	};
}

function room_list(db: Database) {
	const rooms = db.prepare<RoomRow>(`
		SELECT r.* FROM rooms r JOIN room_members m ON r.id = m.room
		WHERE m.id = ? ORDER BY r.rowid`);

	const members = db.prepare<MemberRow>(`
		SELECT id, kind, name, workspace, alias, owner FROM room_members
		WHERE room = ? ORDER BY rowid`);

	return db.transaction((session: string): ChannelRecord[] =>
		rooms.all(session).map((room) => ({
			...room,
			members: members.all(room.id).map(read_member),
		})),
	);
}

function post_writer(db: Database, redact: (text: string) => string) {
	const member = db.prepare<{ alias: string }>(
		'SELECT alias FROM room_members WHERE room = ? AND id = ?',
	);

	const parent = db.prepare(
		'SELECT 1 FROM room_posts WHERE room = ? AND id = ?',
	);

	const version = db.prepare<{ id: string }>(
		'SELECT id FROM room_posts WHERE room = ? AND plan_json IS NOT NULL ORDER BY rowid DESC LIMIT 1',
	);

	const insert = db.prepare<PostRow>(`INSERT INTO room_posts
		(id, room, sender, author, target, text, time, reply_to, plan_json)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`);

	const queue = db.prepare(`INSERT INTO room_deliveries
		(post, recipient, state) VALUES (?, ?, ?)`);

	return db.transaction(
		(
			room: string,
			sender: string,
			target: string,
			text: string,
			recipients: readonly string[],
			{
				reply_to,
				online,
				update,
			}: {
				reply_to?: string;
				online?: ReadonlySet<string>;
				update?: { base?: string; change: unknown };
			} = {},
		): ChannelPost => {
			const author = member.get(room, sender)?.alias;

			if (!author) throw new Error('Sender is not in this room.');

			if (reply_to !== undefined && !parent.get(room, reply_to))
				throw new Error('Reply must be to a post in this room.');

			if (update && version.get(room)?.id !== update.base)
				throw new Error(
					'The shared data changed. Reopen it before editing.',
				);

			target = target.replace(/^@/, '');
			const direct = !update && target !== everyone;
			const ids = new Set(recipients);

			if (direct && ids.size !== 1)
				throw new Error(`Expected one recipient for @${target}.`);

			for (const id of ids) {
				const recipient = member.get(room, id);

				if (!recipient || (direct && recipient.alias !== target))
					throw new Error(
						'Room membership changed. Check the recipients.',
					);
			}

			const post = insert.get(
				crypto.randomUUID(),
				room,
				sender,
				author,
				target,
				redact(text),
				Date.now(),
				reply_to ?? null,
				update ? JSON.stringify(update.change) : null,
			)!;

			for (const recipient of ids)
				queue.run(
					post.id,
					recipient,
					online?.has(recipient) ? 'claimed' : 'pending',
				);

			return read_post(post);
		},
		'immediate',
	);
}

function room_posts(db: Database) {
	const history = db.prepare<PostRow>(
		'SELECT * FROM room_posts WHERE room = ? ORDER BY rowid',
	);

	const lookup = db.prepare<PostRow>(`
		SELECT p.* FROM room_posts p JOIN room_members m ON p.room = m.room
		WHERE m.id = ? AND p.id = ?`);

	const outcomes = db.prepare<ChannelOutcome>(`
		SELECT recipient, state FROM room_deliveries WHERE post = ? ORDER BY rowid`);

	const room_results = db.prepare<ChannelOutcome & { post: string }>(
		`SELECT d.* FROM room_deliveries d JOIN room_posts p ON p.id = d.post
		WHERE p.room = ? ORDER BY d.rowid`,
	);

	const pending = db.prepare<PostRow>(`
		SELECT p.* FROM room_deliveries d JOIN room_posts p ON d.post = p.id
		WHERE d.recipient = ? AND d.state = 'pending' ORDER BY p.rowid`);

	const claim =
		db.prepare(`UPDATE room_deliveries SET state = 'claimed'
		WHERE recipient = ? AND post = ? AND state = 'pending'`);

	const settle = db.prepare(`UPDATE room_deliveries SET state = ?
		WHERE recipient = ? AND post = ? AND state = 'claimed'`);

	return {
		history: (room: string) => history.all(room).map(read_post),
		lookup(session: string, post: string) {
			const row = lookup.get(session, post);

			return row && read_post(row);
		},
		outcomes: (post: string) => outcomes.all(post),
		room_outcomes: (room: string) =>
			Map.groupBy(room_results.all(room), (row) => row.post),
		pending: (recipient: string) =>
			pending.all(recipient).map(read_post),
		claim: (recipient: string, post: string) =>
			claim.run(recipient, post).changes === 1,
		settle(
			recipient: string,
			post: string,
			outcome: Exclude<ChannelOutcome['state'], 'claimed'>,
		) {
			settle.run(outcome, recipient, post);
		},
	};
}

export function open_channels(
	db: Database,
	redact: (text: string) => string,
): ExtensionChannels {
	apply_schema(db, 'collaboration', 2, schema + plan_schema, [
		{ version: 2, sql: plan_schema },
	]);

	const selected = db.prepare<{ room: string }>(
		'SELECT room FROM active_rooms WHERE session = ?',
	);

	const active = (session: string) => selected.get(session)?.room;

	const clear = db.prepare(
		'DELETE FROM active_rooms WHERE session = ?',
	);

	const select = db.prepare(`INSERT INTO active_rooms (session, room)
		VALUES (?, ?) ON CONFLICT (session) DO UPDATE SET room = excluded.room`);

	const insert = db.prepare(
		'INSERT INTO rooms (id, name, coordinator) VALUES (?, ?, ?)',
	);

	const add = db.prepare(`INSERT INTO room_members
		(room, id, kind, name, workspace, alias, owner) VALUES (?, ?, ?, ?, ?, ?, ?)`);

	const rename = db.prepare('UPDATE rooms SET name = ? WHERE id = ?');

	const remove = db.prepare(
		'DELETE FROM room_members WHERE room = ? AND id = ?',
	);

	const cancel = db.prepare(`DELETE FROM room_deliveries
		WHERE recipient = ? AND state IN ('pending', 'claimed')
		AND post IN (SELECT id FROM room_posts WHERE room = ?)`);

	const drop = db.prepare('DELETE FROM rooms WHERE id = ?');

	function invite(room: string, member: ChannelMember) {
		const { id, kind, name, workspace, alias, owner } = member;

		if (alias === everyone)
			throw new Error(`@${everyone} addresses the whole room.`);
		add.run(room, id, kind, name, workspace, alias, owner ?? null);
	}

	const list = room_list(db);

	return {
		revision: revision_reader(db),
		list,
		selection(session: string) {
			const id = active(session);
			const rooms = list(session);

			return { rooms, current: rooms.find((room) => room.id === id) };
		},
		active,
		select(session: string, room: string | undefined) {
			if (room === undefined) clear.run(session);
			else select.run(session, room);
		},
		create: db.transaction(
			(name: string, coordinator: ChannelMember): ChannelRecord => {
				const id = crypto.randomUUID();
				insert.run(id, name, coordinator.id);
				invite(id, coordinator);
				select.run(coordinator.id, id);

				return {
					id,
					name,
					coordinator: coordinator.id,
					members: [coordinator],
				};
			},
			'immediate',
		),
		invite,
		rename(room: string, name: string) {
			rename.run(name, room);
		},
		remove: db.transaction((room: string, member: string) => {
			remove.run(room, member);
			cancel.run(member, room);
		}, 'immediate'),
		delete(room: string) {
			drop.run(room);
		},
		post: post_writer(db, redact),
		...room_posts(db),
	};
}
