import type { Database } from '@svarness/sqlite';

export const plan_schema =
	'ALTER TABLE room_posts ADD COLUMN plan_json TEXT;';

// Frozen legacy columns. Everything except nullable values passes through unchanged.
type RoomRow = { id: string; name: string; coordinator: string };

type MemberRow = { owner: string | null } & Record<
	string,
	string | null
>;

type PostRow = {
	plan_json: string | null;
	reply_to: string | null;
} & Record<string, string | number | null>;

function read_member({ owner, ...member }: MemberRow) {
	return owner === null ? member : { ...member, owner };
}

function read_post({ reply_to, plan_json, ...post }: PostRow) {
	return {
		...post,
		...(reply_to !== null && { reply_to }),
		...(plan_json !== null && { metadata: JSON.parse(plan_json) }),
	};
}

export function read_channel_snapshot(db: Database) {
	const rooms = new Map<
		string,
		RoomRow & { members: ReturnType<typeof read_member>[] }
	>();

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
			.prepare<{ session: string; room: string }>(
				'SELECT * FROM active_rooms ORDER BY rowid',
			)
			.all(),
		posts: db
			.prepare<PostRow>('SELECT * FROM room_posts ORDER BY rowid')
			.all()
			.map(read_post),
		deliveries: db
			.prepare<{ post: string; recipient: string; state: string }>(
				'SELECT * FROM room_deliveries ORDER BY rowid',
			)
			.all(),
	};
}
