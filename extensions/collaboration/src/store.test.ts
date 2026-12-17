import { open_database } from '@svarness/sqlite';
import { coordinator, everyone } from '@svarness/team';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { open_room_store } from './store.ts';
import { plan_recipients, plan_rows, room_plan } from './plan.ts';
import type { RoomMember } from './types.ts';

const lead: RoomMember = {
	id: 'lead-session',
	kind: 'session',
	name: 'Release',
	workspace: '/release',
	alias: coordinator,
};

const peer: RoomMember = {
	id: 'peer-session',
	kind: 'session',
	name: 'Reviewer',
	workspace: '/review',
	alias: 'review',
};

const agent: RoomMember = {
	id: 'agent-session',
	kind: 'agent',
	name: 'api',
	workspace: lead.workspace,
	alias: 'api',
	owner: lead.id,
};

function shared_room() {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'svarness-room-'));
	onTestFinished(() => dir.remove());

	function connect() {
		const db = open_database(join(dir.path, 'state.db'));
		onTestFinished(() => db[Symbol.dispose]());

		return {
			...open_room_store(db, (text) => text.replace('secret', '***')),
			close: () => db.close(),
		};
	}

	const first = connect();
	const room = first.create('release', lead);

	return { first, room, connect };
}

test('independent connections edit one roster without replacing stale snapshots', () => {
	const { first, room, connect } = shared_room();
	const second = connect();
	const before = second.revision();
	expect(second.list(peer.id)).toEqual([]);
	first.invite(room.id, peer);
	expect(second.revision()).not.toBe(before);
	const [snapshot] = second.list(peer.id);
	first.rename(room.id, 'ship');
	second.invite(snapshot.id, agent);
	expect(() =>
		first.invite(room.id, { ...peer, id: 'other' }),
	).toThrow();
	expect(() =>
		second.invite(room.id, { ...agent, alias: 'new' }),
	).toThrow();
	expect(first.list(agent.id)).toEqual([
		{ ...room, name: 'ship', members: [lead, peer, agent] },
	]);
	expect(second.list(lead.id)).toEqual(first.list(agent.id));
});

test('same-name rooms and saved selections are scoped by stable session IDs', () => {
	const { first, room, connect } = shared_room();

	const other = first.create(room.name, {
		...peer,
		alias: coordinator,
	});

	expect(other.id).not.toBe(room.id);
	expect(first.list(peer.id)).toEqual([other]);
	expect(() => first.select(peer.id, room.id)).toThrow();
	first.invite(room.id, peer);
	first.close();

	const reopened = connect();
	expect(reopened.active(peer.id)).toBe(other.id);
	expect(reopened.list(peer.id).map((item) => item.id)).toEqual([
		room.id,
		other.id,
	]);
	reopened.select(peer.id, room.id);
	reopened.select(lead.id, undefined);
	expect(reopened.active(lead.id)).toBeUndefined();
	expect(reopened.list(lead.id)).toHaveLength(1);
	expect(reopened.active(peer.id)).toBe(room.id);
});

test('current membership and reply room are checked before queuing a post', () => {
	const { first, room, connect } = shared_room();
	const second = connect();
	first.invite(room.id, agent);
	first.invite(room.id, peer);
	const other = first.create('private', lead);

	const parent = first.post(other.id, lead.id, coordinator, 'plan', [
		lead.id,
	]);

	second.remove(room.id, agent.id);
	expect(() =>
		first.post(room.id, agent.id, peer.alias, 'hello', [peer.id]),
	).toThrow();
	expect(() =>
		first.post(room.id, lead.id, everyone, 'hello', [
			peer.id,
			agent.id,
		]),
	).toThrow();
	expect(() =>
		first.post(room.id, lead.id, agent.alias, 'hello', [peer.id]),
	).toThrow();
	expect(() =>
		first.post(room.id, lead.id, peer.alias, 'reply', [peer.id], {
			reply_to: parent.id,
		}),
	).toThrow();
	expect(second.history(room.id)).toEqual([]);
	expect(second.pending(peer.id)).toEqual([]);
});

test('a returning recipient can claim each offline post once across connections', () => {
	const { first, room, connect } = shared_room();
	first.invite(room.id, peer);
	first.invite(room.id, agent);

	const post = first.post(room.id, lead.id, '@all', 'secret', [
		peer.id,
		agent.id,
	]);

	first.close();

	const reopened = connect();
	const simultaneous = connect();
	expect(post).toMatchObject({
		author: coordinator,
		target: everyone,
		text: '***',
	});
	expect(reopened.pending(peer.id)).toEqual([post]);
	expect(simultaneous.pending(peer.id)).toEqual([post]);
	expect(reopened.claim(peer.id, post.id)).toBe(true);
	expect(simultaneous.claim(peer.id, post.id)).toBe(false);
	expect(simultaneous.pending(peer.id)).toEqual([]);
	reopened.settle(peer.id, post.id, 'pending');
	expect(simultaneous.claim(peer.id, post.id)).toBe(true);
	simultaneous.settle(peer.id, post.id, 'delivered');
	expect(reopened.claim(agent.id, post.id)).toBe(true);
	reopened.settle(agent.id, post.id, 'failed');
	reopened.close();
	simultaneous.close();

	const last = connect();
	expect(last.pending(peer.id)).toEqual([]);
	expect(last.pending(agent.id)).toEqual([]);
	expect(last.history(room.id)).toEqual([post]);
	last.remove(room.id, peer.id);
	last.remove(room.id, agent.id);
	expect(last.outcomes(post.id)).toEqual([
		{ recipient: peer.id, state: 'delivered' },
		{ recipient: agent.id, state: 'failed' },
	]);
});

test('removal clears only that inbox and selection, not authored replies', () => {
	const { first, room, connect } = shared_room();
	first.invite(room.id, agent);
	first.select(agent.id, room.id);

	const post = first.post(room.id, lead.id, agent.alias, 'ready?', [
		agent.id,
	]);

	const second = connect();
	expect(second.lookup(peer.id, post.id)).toBeUndefined();
	expect(
		second.lookup(agent.id, post.id.slice(0, 8)),
	).toBeUndefined();
	expect(second.lookup(agent.id, post.id)).toEqual(post);

	const reply = second.post(
		room.id,
		agent.id,
		coordinator,
		'yes',
		[lead.id],
		{ reply_to: post.id },
	);

	first.remove(room.id, agent.id);
	expect(second.lookup(agent.id, post.id)).toBeUndefined();
	expect(second.active(agent.id)).toBeUndefined();
	expect(second.list(agent.id)).toEqual([]);
	expect(second.pending(agent.id)).toEqual([]);
	expect(second.claim(agent.id, post.id)).toBe(false);
	expect(second.active(lead.id)).toBe(room.id);
	expect(second.pending(lead.id)).toEqual([reply]);
	expect(reply).toMatchObject({
		sender: agent.id,
		author: agent.alias,
		reply_to: post.id,
	});
	expect(second.history(room.id)).toEqual([post, reply]);
	first.delete(room.id);
	expect(second.active(lead.id)).toBeUndefined();
	expect(second.pending(lead.id)).toEqual([]);
	expect(second.history(room.id)).toEqual([]);
});

test('concurrent edits cannot overwrite a newer decision or enqueue stale work', () => {
	const { first, room, connect } = shared_room();
	first.invite(room.id, peer);
	const second = connect();
	const other = second.create('release', peer);
	const plan = { change: { kind: 'goal' as const, depends: [] } };

	const original = first.post(
		room.id,
		lead.id,
		'goal',
		'secret',
		[],
		{ plan },
	);

	expect(() =>
		second.post(room.id, peer.id, 'goal', 'stale', [lead.id], {
			plan,
		}),
	).toThrow('plan changed');
	expect(first.pending(lead.id)).toEqual([]);
	expect(second.history(room.id)).toEqual([original]);
	expect(original.text).toBe('***');
	expect(second.history(other.id)).toEqual([]);
	second.post(other.id, peer.id, 'goal', 'independent', [], { plan });
	expect(first.history(room.id)).toEqual([original]);
});

test('a decision flags indirect dependencies without reassigning work to a reused alias', () => {
	const { first, room } = shared_room();
	first.invite(room.id, peer);
	first.invite(room.id, agent);

	const question = first.post(
		room.id,
		lead.id,
		'question',
		'API?',
		[],
		{
			plan: { change: { kind: 'question', depends: [] } },
		},
	);

	const build = first.post(room.id, lead.id, 'task', 'Build', [], {
		plan: {
			base: question.id,
			change: {
				kind: 'task',
				owner: agent.id,
				depends: [question.id],
			},
		},
	});

	const docs = first.post(room.id, lead.id, 'task', 'Document', [], {
		plan: {
			base: build.id,
			change: { kind: 'task', owner: peer.id, depends: [build.id] },
		},
	});

	first.remove(room.id, agent.id);
	first.invite(room.id, { ...agent, id: 'replacement' });
	const current = first.list(lead.id)[0]!;

	const change = {
		kind: 'decision' as const,
		item: question.id,
		depends: [],
	};

	const { items } = room_plan(first.history(room.id));
	expect(plan_recipients(items, change, lead.id)).toEqual(
		new Set([agent.id, peer.id]),
	);

	const decision = first.post(
		room.id,
		lead.id,
		'decision',
		'v2',
		[],
		{ reply_to: question.id, plan: { base: docs.id, change } },
	);

	const rows = plan_rows(current, first.history(room.id));
	expect(rows[1].label).toContain('Review · Former member');
	expect(rows[2].label).toContain('Review · @review');
	first.post(room.id, lead.id, 'task', 'Document v2', [], {
		reply_to: docs.id,
		plan: {
			base: decision.id,
			change: { ...docs.plan!, item: docs.id },
		},
	});
	expect(room_plan(first.history(room.id)).review.has(docs.id)).toBe(
		false,
	);
});

test('dispatch reserves online delivery before another connection polls', () => {
	const { first, room, connect } = shared_room();
	first.invite(room.id, peer);
	first.invite(room.id, agent);
	const second = connect();

	const recipients = [peer.id, agent.id];

	const post = first.post(
		room.id,
		lead.id,
		everyone,
		'news',
		recipients,
		{ online: new Set(recipients) },
	);

	expect(second.pending(peer.id)).toEqual([]);
	expect(second.claim(peer.id, post.id)).toBe(false);
	first.settle(peer.id, post.id, 'pending');
	expect(second.pending(peer.id)).toEqual([post]);
	second.remove(room.id, agent.id);
	first.settle(agent.id, post.id, 'pending');
	expect(second.outcomes(post.id)).toEqual([
		{ recipient: peer.id, state: 'pending' },
	]);
});
