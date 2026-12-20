import type { RoomMember, RoomPost, RoomRecord } from './types.ts';

export const alias_base = (name: string) =>
	name.trim().replace(/^@/, '').replace(/\s+/g, '-') || 'session';

export function member_alias(
	members: readonly Pick<RoomMember, 'alias'>[],
	name: string,
	everyone: string,
) {
	const base = alias_base(name);
	let alias = base;
	let suffix = 2;

	while (
		alias === everyone ||
		members.some((item) => item.alias === alias)
	)
		alias = `${base}-${suffix++}`;

	return alias;
}

export function human_member(room: RoomRecord) {
	return room.members.find((member) => member.kind === 'human');
}

export function room_sender(
	room: RoomRecord,
	session: string,
	role: RoomPost['role'] = 'user',
) {
	return role === 'user'
		? (human_member(room)?.id ?? session)
		: session;
}
