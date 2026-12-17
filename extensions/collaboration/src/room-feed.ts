import type {
	ExtensionFeed,
	ExtensionFeedRow,
} from '@svarness/domain/extension-api';
import { room_plan } from './plan.ts';
import { message_option, post_detail } from './room-view.ts';
import type { RoomStore } from './store.ts';
import type { RoomPost, RoomRecord } from './types.ts';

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

export function room_feed(
	store: RoomStore,
	room: RoomRecord,
	watch: RoomWatch,
) {
	return live_room(
		room,
		watch,
		'Live messages',
		'Waiting for messages…',
		(current) => {
			const posts = store.history(current.id);
			const answered = new Set(posts.map((post) => post.reply_to));
			const outcomes = store.room_outcomes(current.id);
			const { items } = room_plan(posts);

			return threads(posts).map((thread) => {
				const last = thread.at(-1)!;

				const waiting = thread.some((post) => {
					if (post.plan)
						return items.get(post.id)?.kind === 'question';

					return (
						post.text.trimEnd().endsWith('?') &&
						!answered.has(post.id)
					);
				});

				const count =
					thread.length > 1 ? '(' + thread.length + ') ' : '';

				const label =
					(waiting ? 'Open · ' : '') +
					count +
					message_option(last).label;

				return {
					id: thread[0]!.id,
					label,
					detail: thread
						.map((post) =>
							post_detail(current, post, outcomes.get(post.id) ?? []),
						)
						.join('\n\n'),
				};
			});
		},
	);
}
