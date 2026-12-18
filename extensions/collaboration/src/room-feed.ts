import type { ExtensionFeed, ExtensionFeedRow } from 'svarness';
import { room_activity } from './activity.ts';
import { room_plan } from './plan.ts';
import {
	channel_label,
	message_option,
	post_detail,
	preview,
	room_help,
} from './room-view.ts';
import type {
	RoomParticipant,
	RoomPost,
	RoomRecord,
	RoomStore,
} from './types.ts';

export type RoomWatch = (
	listener: (room?: RoomRecord) => void,
) => () => void;

export function live_room(
	room: RoomRecord,
	watch: RoomWatch,
	title: string,
	empty: string,
	read: (current: RoomRecord) => ExtensionFeedRow[],
): ExtensionFeed {
	return {
		kind: 'feed',
		title: title + ' · ' + room.name,
		empty,
		subscribe: (publish) =>
			watch((current) =>
				publish(current?.id === room.id ? read(current) : undefined),
			),
	};
}

export function threads(posts: RoomPost[]) {
	const by_id = new Map<string, RoomPost[]>();
	const latest = new Set<RoomPost[]>();

	for (const post of posts) {
		const thread = (post.reply_to && by_id.get(post.reply_to)) || [];
		thread.push(post);
		by_id.set(post.id, thread);
		latest.delete(thread);
		latest.add(thread);
	}

	return [...latest].reverse();
}

type Presence = {
	self: string;
	live: () => ReadonlyMap<string, RoomParticipant> | undefined;
};

function overview(
	room: RoomRecord,
	posts: RoomPost[],
	open: RoomPost[],
	{ self, live }: Presence,
): ExtensionFeedRow {
	const members = room_activity(room, posts, self, live());
	const online = members.filter((m) => m.presence === 'online');
	const detail = members.map((member) => {
		const { alias, kind, presence, agent_status, last_report } =
			member;
		return [
			`@${alias} · ${kind} · ${presence}`,
			agent_status && 'Local agent: ' + agent_status,
			last_report &&
				`Last report: ${last_report.metadata?.report} · ${preview(last_report)}`,
		]
			.filter(Boolean)
			.join(' · ');
	});

	if (open.length) {
		detail.push('', 'Open questions');
		for (const post of open) detail.push(message_option(post).label);
	}
	detail.push('', room_help, '/room reply to notify the author');
	return {
		id: 'members:' + room.id,
		label: `${online.length}/${members.length} online · Open questions: ${open.length}`,
		detail: detail.join('\n'),
	};
}

export function room_feed(
	store: Pick<RoomStore, 'history' | 'room_outcomes'>,
	room: RoomRecord,
	watch: RoomWatch,
	presence?: Presence,
) {
	return live_room(
		room,
		watch,
		'Channel',
		'Waiting for posts…',
		(current) => {
			const posts = store.history(current.id);
			const outcomes = store.room_outcomes(current.id);
			const { items } = room_plan(posts);
			const answered = new Set(posts.map((post) => post.reply_to));
			const open = new Set(
				posts.filter((post) =>
					post.metadata
						? items.get(post.id)?.kind === 'question'
						: post.text.trimEnd().endsWith('?') &&
							!answered.has(post.id),
				),
			);

			// Share one expansion per thread, even when its posts are interleaved.
			const details = new Map<string, string>();
			for (const thread of threads(posts)) {
				const detail = thread
					.map((post) =>
						post_detail(current, post, outcomes.get(post.id) ?? []),
					)
					.join('\n\n');
				for (const post of thread) details.set(post.id, detail);
			}

			// The public feed follows the first row; Home returns to the newest posts.
			const rows = posts.toReversed().map((post) => ({
				id: post.id,
				label: channel_label(
					post,
					outcomes.get(post.id) ?? [],
					open.has(post),
				),
				detail: details.get(post.id)!,
			}));
			if (presence)
				rows.unshift(overview(current, posts, [...open], presence));
			return rows;
		},
	);
}
