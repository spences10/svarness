import { basename } from 'node:path';
import type { ChannelOutcome } from 'svarness';
import { room_activity, type TaskActivity } from './activity.ts';
import { shared_report_detail } from './report.ts';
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

export function post_text(
	room: RoomRecord,
	post: RoomPost,
	target = post_target(post),
	text = post.text,
) {
	const prefix = `[Room ${room.name} · ${target}]`;

	const reply = post.reply_to
		? ` reply to ${compact_id(post.reply_to)}`
		: '';

	return `${prefix} @${post.author}${reply}: ${text}`;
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

export const room_help =
	'/room list to manage · /room post for silent updates · /room @name to notify';

export function room_roster(
	room: RoomRecord,
	session: string,
	online: ReadonlyMap<string, RoomParticipant>,
	everyone: string,
) {
	const activity = room_activity(room, session, online);
	return [
		`Room: ${room.name}`,
		...room.members.map((member, i) => {
			const label = member_label(member);

			if (member.id === session) return `${label} · this session`;

			return `${label} · ${activity[i].presence}`;
		}),
		`@${everyone} · everyone listed above`,
		room_help,
	].join('\n');
}

export const room_actions = [
	{ id: 'create', label: 'Create room' },
	{ id: 'members', label: 'Show members' },
	{ id: 'history', label: 'Channel history' },
	{ id: 'post', label: 'Post update · no notification' },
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

export const preview = (post: RoomPost) =>
	post.text.split(/\r?\n/, 1)[0];

export function task_summary(
	{ task, owner, review, decisions }: TaskActivity,
	view: 'overview' | 'thread',
) {
	const name = owner
		? '@' + owner.alias
		: task.owner
			? 'Former member ' + compact_id(task.owner)
			: 'Unassigned';
	const report = task.last_report;
	const lines = [
		`Task ${compact_id(task.id)} · Owner: ${name} · ` +
			(view === 'overview'
				? preview(task.latest)
				: 'Version: ' + compact_id(task.version)),
	];
	if (review)
		lines.push(
			`Review after ${compact_id(review.id)}: ${preview(review)}`,
		);
	if (report) {
		const label =
			report.id === task.version ? 'Last report' : 'Previous report';
		lines.push(
			`${label}: ${report.metadata?.report} · ` +
				(view === 'overview'
					? preview(report)
					: compact_id(report.id)),
		);
	} else lines.push('No shared report for this assignment');
	if (view === 'thread')
		for (const decision of decisions)
			lines.push(
				`Decision ${compact_id(decision.id)}: ${preview(decision.latest)}`,
			);
	return lines.join('\n  ');
}

export function channel_label(
	post: RoomPost,
	results: readonly ChannelOutcome[],
	open: boolean,
) {
	const time = new Date(post.time).toTimeString().slice(0, 5);
	return [
		`${time} @${post.author}`,
		open && 'Open',
		post.reply_to && !post.metadata && 'Reply',
		post.metadata && post_target(post),
		results.length ? 'Addressed' : 'Passive',
		!post.metadata && results.length > 0 && post_target(post),
		preview(post),
	]
		.filter(Boolean)
		.join(' · ');
}

export function message_option(post: RoomPost) {
	// Pickers cannot distinguish a passive post from a broadcast without outcomes.
	const kind = post.metadata ? ' · ' + post_target(post) : '';
	return {
		id: post.id,
		label: `@${post.author}${kind} · ${preview(post)}`,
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

		return `Delivery · @${member?.alias ?? compact_id(recipient)}: ${state}`;
	});

	const target =
		post.metadata || results.length ? post_target(post) : 'Passive';
	return [
		new Date(post.time).toLocaleString(),
		compact_id(post.id) +
			' · ' +
			post_text(room, post, target, shared_report_detail(post)),
		...outcomes,
	]
		.filter(Boolean)
		.join('\n');
}
