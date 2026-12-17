import { compact_id, post_detail, post_text } from './room-view.ts';
import type { PlanChange, RoomPost, RoomRecord } from './types.ts';

export type PlanItem = PlanChange & {
	id: string;
	latest: RoomPost;
	versions: RoomPost[];
};

export function affected_tasks(
	items: Map<string, PlanItem>,
	change: PlanChange,
) {
	const affected = new Set<string>();
	const dependents = new Map<string, string[]>();

	for (const task of items.values()) {
		if (task.kind !== 'task') continue;

		if (change.kind === 'goal') affected.add(task.id);
		else
			for (const id of task.depends) {
				const list = dependents.get(id) ?? [];
				list.push(task.id);
				dependents.set(id, list);
			}
	}

	const pending = change.item ? [change.item] : [];

	for (const id of pending)
		for (const task of dependents.get(id) ?? []) {
			if (affected.has(task)) continue;
			affected.add(task);
			pending.push(task);
		}

	return affected;
}

export function room_plan(posts: RoomPost[]) {
	const items = new Map<string, PlanItem>();
	const review = new Map<string, RoomPost>();
	let base: string | undefined;

	for (const post of posts) {
		const change = post.metadata;

		if (!change) continue;
		base = post.id;
		const id = change.item ?? post.id;
		const versions = items.get(id)?.versions ?? [];
		versions.push(post);
		items.set(id, { ...change, id, latest: post, versions });
		review.delete(id);

		if (change.item || change.kind === 'goal')
			for (const task of affected_tasks(items, change))
				review.set(task, post);
	}

	return { items, review, base };
}

export function plan_recipients(
	items: Map<string, PlanItem>,
	change: PlanChange,
	sender: string,
) {
	const recipients = new Set<string>();
	const previous = change.item && items.get(change.item);

	if (change.owner) recipients.add(change.owner);

	if (previous) {
		recipients.add(previous.latest.sender);

		if (previous.owner) recipients.add(previous.owner);
	}

	for (const id of affected_tasks(items, change)) {
		const owner = items.get(id)?.owner;

		if (owner) recipients.add(owner);
	}

	recipients.delete(sender);

	return recipients;
}

export function plan_rows(room: RoomRecord, posts: RoomPost[]) {
	const { items, review } = room_plan(posts);
	const sources = new Map(posts.map((post) => [post.id, post]));

	const members = new Map(
		room.members.map((member) => [member.id, '@' + member.alias]),
	);

	const owner = (id: string) =>
		members.get(id) ?? 'Former member ' + compact_id(id);

	return [...items.values()].map((item) => {
		const { id, latest, versions, kind } = item;
		const state = kind === 'question' ? 'Open' : kind;
		const reason = review.get(id);
		const status = reason ? 'Review' : state;

		const label = [
			status,
			item.owner && owner(item.owner),
			latest.text.split('\n')[0],
		]
			.filter(Boolean)
			.join(' · ');

		const history = versions.map((post) => {
			const source = post.reply_to && sources.get(post.reply_to);
			const change = post.metadata!;

			return [
				post_detail(room, post, []),
				change.owner && 'Owner: ' + owner(change.owner),
				...change.depends.map(
					(key) =>
						'Depends on: ' +
						compact_id(key) +
						' · ' +
						items.get(key)?.latest.text,
				),
				source &&
					!source.metadata &&
					'Proposed by @' + source.author + ': ' + source.text,
			]
				.filter(Boolean)
				.join('\n');
		});

		if (reason)
			history.push('Review after: ' + post_text(room, reason));

		return { id, label, detail: history.reverse().join('\n\n') };
	});
}
