import type {
	RoomMember,
	RoomParticipant,
	RoomPost,
	RoomRecord,
} from './types.ts';

export type MemberActivity = Pick<
	RoomMember,
	'id' | 'alias' | 'kind'
> & {
	presence: 'online' | 'disconnected' | 'unknown';
	agent_status?: string;
	last_report?: RoomPost;
};

// Presence describes this viewer's directory, not work on a room task.
export function room_activity(
	room: RoomRecord,
	posts: readonly RoomPost[],
	self: string,
	live?: ReadonlyMap<string, RoomParticipant>,
): MemberActivity[] {
	const reports = new Map<string, RoomPost>();
	for (const post of posts)
		if (post.room === room.id && post.metadata?.report)
			reports.set(post.sender, post);

	return room.members.map(({ id, alias, kind, owner }) => {
		const participant = live?.get(id);
		// Peer discovery lists sessions, but only our own team lists agents.
		const local_agent = kind === 'agent' && owner === self;
		let presence: MemberActivity['presence'] = 'unknown';
		if (id === self || participant) presence = 'online';
		else if (live && (kind === 'session' || local_agent))
			presence = 'disconnected';

		return {
			id,
			alias,
			kind,
			presence,
			agent_status: local_agent ? participant?.status : undefined,
			last_report: reports.get(id),
		};
	});
}
