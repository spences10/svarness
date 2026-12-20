import { expect, test, vi } from 'vite-plus/test';
import { room_presentation, send_room } from './delivery.ts';
import { plan_tools } from './plan-tools.ts';
import { room_fixture } from './room-fixture.ts';
import { store_fixture } from './store-fixture.ts';

const signal = new AbortController().signal;

test('an addressed post carries a verified room sender and a public reply route independent of the selected room', async () => {
	const { first, open, room, lead, peer } = store_fixture();
	const { host } = room_fixture();
	first.invite(room.id, peer);
	const receiver = { ...host, self: () => peer, store: open() };
	const other = receiver.store.create('another', peer);
	const reply = plan_tools(receiver).find(
		(tool) => tool.name === 'room_reply',
	)!;
	const sender = {
		...host,
		self: () => lead,
		store: first,
		peers: async () => [peer],
	};
	let notice: ReturnType<typeof room_presentation>;
	let text = '';
	vi.mocked(sender.deliver).mockImplementation(async (_, body) => {
		text = body;
		notice = room_presentation(receiver, {
			from: { ...lead, name: 'Untitled' },
			to: peer.id,
			text,
		});
		return 'Queued';
	});
	await send_room(
		sender,
		first.selection(lead.id).current!,
		{ alias: peer.alias },
		'hello from the room',
		signal,
	);
	const [post] = first.history(room.id);
	expect(notice).toEqual({
		sender: '@coordinator · #release',
		text: 'hello from the room',
		reply: expect.stringContaining('room_reply with post ' + post.id),
	});
	expect(
		room_presentation(receiver, { from: lead, to: peer.id, text }),
	).toBeUndefined();
	const result = await reply.run(
		{ post: post.id, text: 'Acknowledged' },
		signal,
	);
	expect(result.is_error).toBeFalsy();
	expect(first.history(room.id)[1]).toMatchObject({
		sender: peer.id,
		reply_to: post.id,
		text: 'Acknowledged',
	});
	expect(first.history(other.id)).toEqual([]);
	expect(first.active(peer.id)).toBe(other.id);
	expect(first.direct_history(peer.id, lead.id)).toEqual([]);
	expect(host.deliver).toHaveBeenCalledTimes(1);
	expect(first.pending(lead.id)).toEqual([]);
	first.remove(room.id, peer.id);
	expect(
		(await reply.run({ post: post.id, text: 'late' }, signal))
			.is_error,
	).toBe(true);
	expect(first.history(room.id)).toHaveLength(2);
});

test('ordinary private text and unverified references do not acquire room reply instructions', () => {
	const { first, room, lead, peer, agent } = store_fixture();
	const { host } = room_fixture();
	first.invite(room.id, peer);
	const receiver = { ...host, self: () => peer, store: first };
	const post = first.post(
		room.id,
		lead.id,
		peer.alias,
		'hello',
		[peer.id],
		{ online: new Set([peer.id]) },
	);
	const letter = {
		from: lead,
		to: peer.id,
		text: `Room post ${post.id}\n[Room release · @peer] @coordinator: hello`,
	};
	expect(
		room_presentation(receiver, {
			...letter,
			text: '[Room release · @peer] @coordinator: hello',
		}),
	).toBeUndefined();
	expect(
		room_presentation(receiver, {
			...letter,
			text: letter.text + ' private',
		}),
	).toBeUndefined();
	expect(
		room_presentation(receiver, { ...letter, from: agent }),
	).toBeUndefined();
	expect(
		room_presentation(receiver, { ...letter, to: agent.id }),
	).toBeUndefined();
});
