import {
	mkdtempDisposableSync,
	readdirSync,
	readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HarnessApi } from 'svarness';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { receive_pending } from './delivery.ts';
import { connect_rooms } from './handoff.ts';
import register_collaboration from './index.ts';
import { room_messaging } from './messaging.ts';
import { room_fixture } from './room/fixture.ts';
import type { RoomMessaging, RoomSnapshot } from './types.ts';

function migration() {
	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'collaboration-import-'),
	);
	onTestFinished(() => dir.remove());
	const { host, room } = room_fixture();
	const [lead, peer] = room.members;
	const post = {
		id: 'old',
		room: room.id,
		sender: 'removed',
		author: 'former',
		target: 'all',
		text: 'test-secret',
		time: 2,
	};
	const snapshot: RoomSnapshot = {
		format: 1,
		source: 'first',
		rooms: [room],
		selections: [{ session: lead.id, room: room.id }],
		posts: [
			post,
			{
				...post,
				id: 'goal',
				time: 1,
				reply_to: post.id,
				text: 'ship',
				metadata: { kind: 'goal', depends: [] },
			},
		],
		deliveries: [
			{ post: post.id, recipient: lead.id, state: 'pending' },
			{ post: post.id, recipient: peer.id, state: 'claimed' },
			{ post: post.id, recipient: 'away', state: 'queued' },
			{ post: post.id, recipient: 'gone', state: 'failed' },
			{ post: 'goal', recipient: lead.id, state: 'delivered' },
		],
	};
	const handoff = vi.fn((_destination: string) =>
		structuredClone(snapshot),
	);
	const redact = vi.fn((text: string) =>
		text.replaceAll('test-secret', '***'),
	);
	const messaging: RoomMessaging = {
		...host,
		handoff,
		redact,
	};
	function connect() {
		const rooms = connect_rooms(dir.path, messaging);
		onTestFinished(rooms.close!);
		return rooms;
	}
	return {
		connect,
		handoff,
		redact,
		snapshot,
		dir,
		lead,
		peer,
		room,
		host,
		messaging,
		post,
	};
}

test('a failed import rolls back and retry keeps the destination, order, masks and plan version', () => {
	const {
		connect,
		handoff,
		redact,
		snapshot,
		dir,
		lead,
		room,
		post,
	} = migration();
	redact
		.mockImplementationOnce(() => '***')
		.mockImplementationOnce(() => {
			throw new Error('interrupted');
		});
	expect(connect).toThrow('interrupted');
	const first = connect();
	const { store } = first.host;
	expect(store.selection(lead.id).current).toEqual(room);
	expect(store.history(room.id)).toEqual([
		{ ...post, text: '***' },
		snapshot.posts[1],
	]);
	expect(store.outcomes(post.id).map((d) => d.state)).toEqual([
		'pending',
		'claimed',
		'queued',
		'failed',
	]);
	expect(store.outcomes('goal')[0].state).toBe('delivered');
	const change = { kind: 'goal' as const, depends: [] };
	expect(() =>
		store.post(room.id, lead.id, 'goal', 'stale', [], {
			update: { change },
		}),
	).toThrow('shared data changed');
	const update = store.post(
		room.id,
		lead.id,
		'goal',
		'test-secret',
		[],
		{
			update: { base: 'goal', change },
		},
	);
	expect(update.text).toBe('***');
	store.select(lead.id, undefined);
	first.close!();
	const resumed = connect().host.store;
	expect(resumed.active(lead.id)).toBeUndefined();
	expect(resumed.history(room.id).at(-1)).toEqual(update);
	expect(new Set(handoff.mock.calls.map(([id]) => id)).size).toBe(1);
	const folder = join(dir.path, 'collaboration');
	for (const file of readdirSync(folder))
		expect(
			readFileSync(join(folder, file)).includes('test-secret'),
		).toBe(false);
});

test('independent connections consume once and only reconcile outstanding legacy claims', async () => {
	const { connect, handoff, snapshot, lead, peer, host, post } =
		migration();
	const session = connect();
	const first = session.host;
	const second = connect().host;
	await Promise.all([
		receive_pending(first),
		receive_pending(second),
	]);
	expect(host.deliver).toHaveBeenCalledTimes(1);
	const receipt = vi.mocked(host.deliver).mock.calls[0][3]!;
	session.close!();
	receipt('inbox');
	expect(second.store.outcomes(post.id)[0].state).toBe('delivered');
	expect(second.store.claim(peer.id, post.id)).toBe(false);
	const before = second.store.revision();
	snapshot.deliveries[1].state = 'pending';
	expect(second.store.revision()).not.toBe(before);
	expect(second.store.claim(peer.id, post.id)).toBe(true);
	const restarted = connect().host.store;
	expect(restarted.claim(peer.id, post.id)).toBe(false);
	expect(restarted.pending(lead.id)).toEqual([]);
	handoff.mockClear();
	restarted.revision();
	expect(handoff).not.toHaveBeenCalled();
});

test('sources with identical keys stay isolated and deleted history is never imported again', () => {
	const { connect, snapshot, room, lead } = migration();
	const first = connect();
	first.host.store.delete(room.id);
	first.close!();
	snapshot.source = 'second';
	expect(connect().host.store.list(lead.id)).toEqual([room]);
	snapshot.source = 'first';
	expect(connect().host.store.list(lead.id)).toEqual([]);
});

test('an interrupted handoff fails the connection', () => {
	const { dir, host, handoff } = migration();
	handoff.mockImplementation(() => {
		throw new Error('different destination');
	});
	expect(() =>
		connect_rooms(dir.path, { ...host, handoff, redact: String }),
	).toThrow('different destination');
});

test('local deliveries use the session queue; peers and workers use Agents', async () => {
	const { host, room, life } = room_fixture();
	const [lead, peer] = room.members;
	const send = vi.fn(async () => 'Sent');
	const enqueue = vi.fn();
	const session = {
		id: () => lead.id,
		enqueue,
		redact: (text: string) =>
			text.replace('private-value', '[masked]'),
	};
	const transport = room_messaging(
		{
			provided: () => [null, { ...host, send, agents: () => [peer] }],
			session: () => session,
			helpers: { redact: String },
		} as unknown as HarnessApi,
		life.signal,
	)!;
	expect(transport.redact('key: private-value')).toBe(
		'key: [masked]',
	);
	const receipt = vi.fn();
	await transport.deliver(lead, 'local', life.signal, receipt);
	expect(enqueue).toHaveBeenCalledWith('local', receipt);
	const [worker] = transport.agents();
	expect(worker).toMatchObject({
		id: peer.id,
		owner: lead.id,
		kind: 'agent',
	});
	await transport.deliver(worker, 'remote', life.signal);
	expect(send).toHaveBeenCalledWith(peer.id, 'remote', life.signal);
	life.abort();
	await expect(
		transport.deliver(peer, 'late', new AbortController().signal),
	).rejects.toThrow();
	expect(send).toHaveBeenCalledTimes(1);
});

test('provider reload closes the store and resumes fresh rooms without opening legacy storage', () => {
	const { dir, messaging, snapshot, lead } = migration();
	Object.assign(snapshot, {
		rooms: [],
		selections: [],
		posts: [],
		deliveries: [],
	});
	function load() {
		let dispose!: () => void;
		let start!: (event: { signal: AbortSignal }) => void;
		const title = vi.fn();
		register_collaboration({
			config_dir: dir.path,
			events: { on: vi.fn() },
			provide: vi.fn(),
			provided: (key: string) =>
				key === 'agents.messaging'
					? [{ ...messaging, send: vi.fn() }]
					: [],
			register_mentions: () => title,
			session: () => ({
				redact: messaging.redact,
				id: () => lead.id,
				title: () => lead.name,
				legacy: (key: string, destination: string) => {
					expect(key).toBe('collaboration');
					return messaging.handoff(destination);
				},
			}),
			register_tool_source: vi.fn(),
			register_command: vi.fn(),
			on: (event: string, handler: () => void) => {
				if (event === 'dispose') dispose = handler;
				if (event === 'session_start') start = handler;
			},
		} as unknown as HarnessApi);
		start({ signal: messaging.lifetime() });
		return { dispose, title };
	}
	const initial = load();
	initial.dispose();
	const writer = connect_rooms(dir.path, messaging);
	writer.host.store.create('fresh', lead);
	writer.close!();
	const resumed = load();
	expect(resumed.title).toHaveBeenCalledWith('Room · fresh');
	resumed.dispose();
});
