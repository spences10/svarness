import type {
	ChannelMember,
	ChannelPost,
	ChannelRecord,
	ChannelSnapshot,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';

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
