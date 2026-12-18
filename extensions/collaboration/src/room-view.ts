import { basename } from 'node:path';
import type { ChannelOutcome } from 'svarness';
import type {
	RoomMember,
	RoomParticipant,
	RoomPost,
	RoomRecord,
} from './types.ts';

export const compact_id = (id: string) => id.slice(0, 8);

const post_target = (post: RoomPost) =>
	post.metadata
		? 'Plan · ' + (post.metadata.report ?? post.metadata.kind)
		: '@' + post.target;

export function post_text(room: RoomRecord, post: RoomPost) {
	const prefix = `[Room ${room.name} · ${post_target(post)}]`;

	const reply = post.reply_to
		? ` reply to ${compact_id(post.reply_to)}`
		: '';

	return `${prefix} @${post.author}${reply}: ${post.text}`;
}

export const alias_base = (name: string) =>
	name.trim().replace(/^@/, '').replace(/\s+/g, '-') || 'session';

export function member_detail(
	member: RoomParticipant,
	alias?: string,
) {
	const { kind, name, workspace, id, status } = member;

	const detail =
		kind === 'agent'
			? status
			: `${compact_id(id)} · ${basename(workspace)}`;

	if (!alias) return detail ?? '';

	return [
		kind === 'agent' ? 'Agent' : 'Session',
		alias !== alias_base(name) && name,
		kind === 'session' && detail,
	]
		.filter(Boolean)
		.join(' · ');
}

export const member_label = (member: RoomMember) =>
	`@${member.alias} · ${member_detail(member, member.alias)}`;

export function room_roster(
	room: RoomRecord,
	session: string,
	online: ReadonlyMap<string, RoomParticipant>,
	everyone: string,
) {
	return [
		`Room: ${room.name}`,
		...room.members.map((member) => {
			const label = member_label(member);

			if (member.id === session) return `${label} · this session`;

			return `${label} · ${online.has(member.id) ? 'online' : 'offline'}`;
		}),
		`@${everyone} · everyone listed above`,
		'/room to manage · /room @name message',
	].join('\n');
}

export const room_actions = [
	{ id: 'create', label: 'Create room' },
	{ id: 'members', label: 'Show members' },
	{ id: 'history', label: 'Live messages' },
	{ id: 'reply', label: 'Reply to a message' },
	{ id: 'plan', label: 'Shared plan' },
	{ id: 'plan edit', label: 'Update plan' },
	{ id: 'invite', label: 'Invite agent or session' },
	{ id: 'remove', label: 'Remove member' },
	{ id: 'rename', label: 'Rename room' },
	{ id: 'leave', label: 'Leave room' },
	{ id: 'delete', label: 'Delete room' },
];

export function room_option(room: RoomRecord, active?: RoomRecord) {
	return {
		id: room.id,
		label: room.name,
		description: [
			room === active && 'active',
			`${room.members.length} in room`,
			room.members.find((member) => member.id === room.coordinator)
				?.name,
			compact_id(room.id),
		]
			.filter(Boolean)
			.join(' · '),
	};
}

export function room_menu(rooms: RoomRecord[], active?: RoomRecord) {
	return {
		kind: 'pick' as const,
		title: active ? 'Rooms · ' + active.name : 'Rooms',
		options: [
			...rooms.map((room) => room_option(room, active)),
			...room_actions.filter(({ id }) => active || id === 'create'),
		],
	};
}

export function message_option(post: RoomPost) {
	return {
		id: post.id,
		label: `@${post.author} → ${post_target(post)} · ${post.text.split('\n')[0]}`,
		description: compact_id(post.id),
	};
}

export function post_detail(
	room: RoomRecord,
	post: RoomPost,
	results: readonly ChannelOutcome[],
) {
	const outcomes = results.map(({ recipient, state }) => {
		const member = room.members.find((item) => item.id === recipient);

		return `@${member?.alias ?? compact_id(recipient)}: ${state}`;
	});

	return [
		compact_id(post.id) + ' · ' + post_text(room, post),
		...outcomes,
	]
		.filter(Boolean)
		.join('\n');
}
