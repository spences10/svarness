import { open_database } from '@svarness/sqlite';
import {
	coordinator,
	everyone,
	type ChannelMember,
} from '@svarness/domain';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { handoff_channels } from './channel-handoff.ts';
import { open_channels } from './channels.ts';

const lead: ChannelMember = {
	id: 'lead-session',
	kind: 'session',
	name: 'Release',
	workspace: '/release',
	alias: coordinator,
};

const peer: ChannelMember = {
	id: 'peer-session',
	kind: 'session',
	name: 'Reviewer',
	workspace: '/review',
	alias: 'review',
};

const agent: ChannelMember = {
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
			...open_channels(db, (text) => text.replace('secret', '***')),
			db,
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
		{ update: plan },
	);

	expect(() =>
		second.post(room.id, peer.id, 'goal', 'stale', [lead.id], {
			update: plan,
		}),
	).toThrow('shared data changed');
	expect(first.pending(lead.id)).toEqual([]);
	expect(second.history(room.id)).toEqual([original]);
	expect(original.text).toBe('***');
	expect(second.history(other.id)).toEqual([]);
	second.post(other.id, peer.id, 'goal', 'independent', [], {
		update: plan,
	});
	expect(first.history(room.id)).toEqual([original]);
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

test('handoff stops already-open writers from changing rooms, selection or posts', () => {
	const { first, room, connect } = shared_room();
	const legacy = connect();
	legacy.invite(room.id, peer);
	const snapshot = handoff_channels(first.db, 'destination');

	expect(() => legacy.create('another', lead)).toThrow(/migrated/i);
	expect(() => legacy.rename(room.id, 'new')).toThrow(/migrated/i);
	expect(() => legacy.invite(room.id, agent)).toThrow(/migrated/i);
	expect(() => legacy.remove(room.id, peer.id)).toThrow(/migrated/i);
	expect(() => legacy.select(peer.id, room.id)).toThrow(/migrated/i);
	expect(() => first.select(lead.id, undefined)).toThrow(/migrated/i);
	expect(() =>
		legacy.post(room.id, peer.id, coordinator, 'late', [lead.id]),
	).toThrow(/migrated/i);
	expect(() => legacy.delete(room.id)).toThrow(/migrated/i);
	expect(handoff_channels(legacy.db, 'destination')).toEqual(
		snapshot,
	);
});

test('handoff preserves outstanding claims and accepts late receipts once without replay', () => {
	const { first, room, connect } = shared_room();
	const legacy = connect();
	first.invite(room.id, peer);
	first.invite(room.id, agent);
	const recipients = [lead.id, peer.id, agent.id];

	const broadcast = (text: string, online?: Set<string>) =>
		first.post(room.id, lead.id, everyone, text, recipients, {
			online,
		});

	const sent = broadcast('news', new Set(recipients));
	const next = broadcast('update');
	expect(legacy.claim(lead.id, next.id)).toBe(true);
	expect(legacy.claim(agent.id, next.id)).toBe(true);
	expect(legacy.pending(peer.id)).toEqual([next]);

	const snapshot = handoff_channels(first.db, 'destination');
	expect(snapshot.posts).toEqual([sent, next]);
	expect(snapshot.deliveries).toEqual([
		{ post: sent.id, recipient: lead.id, state: 'claimed' },
		{ post: sent.id, recipient: peer.id, state: 'claimed' },
		{ post: sent.id, recipient: agent.id, state: 'claimed' },
		{ post: next.id, recipient: lead.id, state: 'claimed' },
		{ post: next.id, recipient: peer.id, state: 'pending' },
		{ post: next.id, recipient: agent.id, state: 'claimed' },
	]);
	expect(() => legacy.claim(peer.id, next.id)).toThrow(/migrated/i);

	first.settle(lead.id, sent.id, 'delivered');
	first.settle(peer.id, sent.id, 'queued');
	first.settle(agent.id, sent.id, 'failed');
	legacy.settle(agent.id, next.id, 'pending');

	// A second receipt cannot overwrite the first or restart dispatch.
	legacy.settle(lead.id, sent.id, 'failed');
	first.settle(agent.id, next.id, 'delivered');
	expect(() => legacy.claim(agent.id, next.id)).toThrow(/migrated/i);

	const final = handoff_channels(legacy.db, 'destination');
	expect(final.deliveries).toEqual([
		{ post: sent.id, recipient: lead.id, state: 'delivered' },
		{ post: sent.id, recipient: peer.id, state: 'queued' },
		{ post: sent.id, recipient: agent.id, state: 'failed' },
		{ post: next.id, recipient: lead.id, state: 'claimed' },
		{ post: next.id, recipient: peer.id, state: 'pending' },
		{ post: next.id, recipient: agent.id, state: 'pending' },
	]);
	first.close();
	legacy.close();
	using reopened = open_database(first.db.filename);
	expect(handoff_channels(reopened, 'destination')).toEqual(final);
});

test.each([1, 2])(
	'v%i hands off all rooms in insertion order and survives restart',
	(version) => {
		const { first: store, room } = shared_room();
		const { db } = store;
		store.invite(room.id, agent);

		const post = store.post(room.id, agent.id, coordinator, 'Ship?', [
			lead.id,
		]);

		const other = store.create(room.name, { ...lead, id: 'remote' });

		const unrelated = store.post(
			other.id,
			other.coordinator,
			everyone,
			'Elsewhere',
			[],
		);

		// A clock change must not reorder the two rooms' posts.
		unrelated.time = 1;
		db.prepare('UPDATE room_posts SET time = ? WHERE id = ?').run(
			unrelated.time,
			unrelated.id,
		);

		const reply = store.post(room.id, lead.id, everyone, 'Yes', [], {
			reply_to: post.id,
		});

		const posts = [post, unrelated, reply];
		const renamed = { ...agent, alias: 'qa' };
		store.remove(room.id, agent.id);
		store.invite(room.id, renamed);
		store.select(lead.id, undefined);
		store.select(renamed.id, room.id);

		if (version === 1) {
			db.exec(`ALTER TABLE room_posts DROP COLUMN plan_json;
			UPDATE schema_versions SET version = 1 WHERE module = 'collaboration'`);
		} else {
			const goal = store.post(room.id, lead.id, 'goal', 'Ship', [], {
				update: { change: { kind: 'goal', depends: [] } },
			});

			const update = {
				base: goal.id,
				change: { kind: 'revision', previous: goal.id },
			};

			posts.push(
				goal,
				store.post(room.id, lead.id, 'goal', 'Ship Friday', [], {
					update,
				}),
			);
		}

		const snapshot = handoff_channels(db, 'target');
		expect(snapshot).toEqual({
			format: 1,
			source: expect.stringMatching(/\S/),
			rooms: [{ ...room, members: [lead, renamed] }, other],
			selections: [
				{ session: other.coordinator, room: other.id },
				{ session: renamed.id, room: room.id },
			],
			posts,
			deliveries: [
				{ post: post.id, recipient: lead.id, state: 'pending' },
			],
		});
		db.close();

		using reopened = open_database(db.filename);
		expect(() => open_channels(reopened, (text) => text)).toThrow(
			'version 3',
		);
		expect(() => handoff_channels(reopened, 'other')).toThrow(
			/destination/i,
		);
		expect(handoff_channels(reopened, 'target')).toEqual(snapshot);
		expect(
			reopened
				.prepare('SELECT id FROM room_posts ORDER BY rowid')
				.values(),
		).toEqual(posts.map(({ id }) => [id]));
	},
);

test('malformed plan data leaves the legacy store writable and the destination unbound', () => {
	const { first, room } = shared_room();
	const { db } = first;
	const post = first.post(room.id, lead.id, everyone, 'Ship?', []);
	db.exec("UPDATE room_posts SET plan_json = ''");
	expect(() => handoff_channels(db, 'interrupted')).toThrow();
	first.rename(room.id, 'still writable');
	db.exec('UPDATE room_posts SET plan_json = NULL');
	expect(handoff_channels(db, 'retry').posts).toEqual([post]);
});
