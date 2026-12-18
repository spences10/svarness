import type { ChannelOutcome, ExtensionFeedRow } from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import { room_feed, type RoomWatch } from './room-feed.ts';
import { room_fixture } from './room-fixture.ts';
import type { RoomParticipant, RoomPost } from './types.ts';

function channel() {
	const { room, posts, store, host } = room_fixture();
	function post(
		id: string,
		text: string,
		reply_to?: string,
	): RoomPost {
		return {
			id,
			room: room.id,
			author: 'lead',
			sender: 'lead',
			target: 'all',
			text,
			reply_to,
			time: new Date(2026, 1, 1, 9, 30).getTime(),
		};
	}

	const outcomes = new Map<string, ChannelOutcome[]>();
	const live = new Map<string, RoomParticipant>();
	const stop = vi.fn();
	let refresh!: Parameters<RoomWatch>[0];
	let rows: readonly ExtensionFeedRow[] | undefined;
	vi.mocked(store.room_outcomes).mockReturnValue(outcomes);
	const feed = room_feed(
		store,
		room,
		(listener) => {
			refresh = listener;
			listener(room);
			return stop;
		},
		{ self: 'lead', live: () => live },
	);
	const close = feed.subscribe((next) => {
		rows = next;
	});
	return {
		room,
		posts,
		post,
		outcomes,
		live,
		close,
		stop,
		host,
		read(current = room) {
			refresh(current);
			return rows;
		},
	};
}

test('presence refreshes without posts and closes on a room switch', () => {
	const view = channel();
	const { room } = view;
	const [members] = view.read()!;
	expect(members.detail).toContain('@api · session · disconnected');
	view.live.set('api', { ...room.members[1], name: 'Private title' });
	const [online] = view.read()!;
	expect(online.id).toBe(members.id);
	expect(online.label).toContain('2/3 online');
	expect(view.host.store.pending).not.toHaveBeenCalled();
	expect(view.host.deliver).not.toHaveBeenCalled();
	expect(online.detail).not.toContain('Private title');
	expect(view.read({ ...room, id: 'another' })).toBeUndefined();
	view.close();
	expect(view.stop).toHaveBeenCalledOnce();
});

test('newest posts keep their IDs and linked threads grow across unrelated broadcasts', () => {
	const { post, posts, outcomes, read } = channel();
	posts.push(
		post('question', 'Ready?'),
		post('notice', 'Release\nDetails'),
	);
	outcomes.set('notice', [{ recipient: 'api', state: 'pending' }]);
	const [, notice, question] = read()!;
	expect(notice.label).toContain('@all');
	expect(notice.label).not.toContain('Details');
	expect(notice.detail).toContain('@api: pending');
	expect(notice.detail).toContain('Details');
	expect(question.label).toContain('09:30 @lead · Open · Passive');
	expect(question.label + question.detail).not.toContain('@all');
	posts.push({ ...post('reply', 'Yes', question.id), target: 'api' });
	outcomes.set('reply', [{ recipient: 'api', state: 'queued' }]);
	const [, reply, other, original] = read()!;
	expect([reply.id, other.id, original.id]).toEqual([
		'reply',
		notice.id,
		question.id,
	]);
	expect(reply.label).toContain('Reply · Addressed · @api');
	expect(original.label).not.toContain('Open');
	expect(original.detail).toBe(reply.detail);
	expect(original.detail).toMatch(
		/Ready\?[\s\S]+reply to question: Yes/,
	);
	expect(original.detail).not.toContain('Release\nDetails');
});

test('a proposal leaves the shared question open until the saved decision', () => {
	const { post, posts, read } = channel();
	posts.push(
		{
			...post('q', 'Choose a date'),
			metadata: { kind: 'question', depends: [] },
		},
		post('proposal', 'Tuesday', 'q'),
	);
	const [members, proposal, question] = read()!;
	expect(members.detail).toContain('Choose a date');
	expect(proposal.label).toContain('Reply');
	expect(question.label).toContain('Open');
	posts.push({
		...post('choice', 'Tuesday', 'proposal'),
		metadata: { kind: 'decision', item: 'q', depends: [] },
	});
	const [updated, decision, , resolved] = read()!;
	expect(updated.label).toContain('Open questions: 0');
	expect(decision.label).toContain('Plan · decision');
	expect(resolved.label).not.toContain('Open');
	expect(resolved.detail).toContain('reply to proposal');
});

test('only a directed report displays a recipient and the overview follows the latest report', () => {
	const { post, posts, outcomes, read } = channel();
	posts.push(
		{
			...post('task', 'Check'),
			metadata: { kind: 'task', depends: [] },
		},
		{
			...post('first', 'Waiting', 'task'),
			metadata: {
				kind: 'task',
				item: 'task',
				report: 'blocked',
				depends: [],
			},
		},
		{
			...post('next', 'Passed\nEvidence: test output', 'task'),
			metadata: {
				kind: 'task',
				item: 'task',
				report: 'verified',
				notify: 'api',
				depends: [],
			},
		},
	);
	outcomes.set('next', [{ recipient: 'api', state: 'delivered' }]);
	const [members, next, first] = read()!;
	expect(first.label).toContain('blocked · Passive');
	expect(next.label).toContain('verified · Addressed');
	expect(next.detail).toContain('@api: delivered');
	expect(members.detail).toContain('Last report: verified · Passed');
	expect(members.detail).not.toContain('Waiting');
	expect(members.detail).not.toContain('Evidence:');
	expect(next.detail).toContain('Evidence: test output');
});
