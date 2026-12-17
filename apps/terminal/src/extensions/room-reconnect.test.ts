import { agent_chat } from '@svarness/app/agent/agent.svelte';
import { until } from '@svarness/test-support';
import { join } from 'node:path';
import { expect } from 'vite-plus/test';
import { extension_workspace } from '../test/extensions.ts';
import { room_host, room_test as test } from '../test/room.ts';

async function invite_to_release(
	host: Awaited<ReturnType<typeof room_host>>,
	query: string,
) {
	const { keys, frame, dispose } = await host.render(100);

	await host.room('release');
	const invited = host.room('invite');
	await frame('Invite to release');
	await keys.typeText(query);
	await frame('› @' + query);
	keys.pressEnter();
	expect(await invited).toContain('@' + query);

	return dispose;
}

test('a second session sees the same room, replies and reconnects after both instances close', async () => {
	const file = join(extension_workspace().cwd, 'state.db');
	const owner = await room_host(true, file);
	const peer = await room_host(true, file);
	owner.services.rename_session('lead');
	peer.services.rename_session('collab-reviewer');
	owner.connect();
	peer.connect();
	const lead = owner.services.current_session();
	const reviewer = peer.services.current_session();

	const close_owner = await invite_to_release(
		owner,
		'collab-reviewer',
	);

	const id = owner.store.active(lead)!;
	expect(peer.store.list(reviewer).map((room) => room.id)).toEqual([
		id,
	]);

	const { keys, frame, dispose } = await peer.render(110);

	const list = peer.room('list');
	await frame('release · 2 in room');
	keys.pressEnter();
	expect(await list).toContain('@coordinator');
	expect(peer.store.active(reviewer)).toBe(id);
	expect(await owner.room('@collab-reviewer ready?')).toContain(
		'sent',
	);
	await until(
		() =>
			peer.chat.messages.length === 2 && peer.chat.phase === 'idle',
	);
	const [question] = owner.store.history(id);
	expect(owner.store.outcomes(question.id)).toEqual([
		{ recipient: reviewer, state: 'queued' },
	]);
	const reply = peer.room('reply ready');
	await frame('@coordinator → @collab-reviewer');
	keys.pressEnter();
	expect(await reply).toContain('@coordinator: sent');
	await until(
		() =>
			owner.chat.messages.length === 2 && owner.chat.phase === 'idle',
	);
	await dispose();
	peer.dispose();
	expect(await owner.room('@collab-reviewer later')).toContain(
		'queued for reconnect',
	);
	expect(owner.store.pending(reviewer)).toMatchObject([
		{ text: 'later' },
	]);

	const report = owner.stores.observability.delivery_report({
		workspace: owner.services.workspace,
		session_id: lead,
	});

	expect(
		report.exchanges.filter((row) => row.channel === 'room'),
	).toEqual([expect.objectContaining({ messages: 1 })]);
	await close_owner();
	owner.dispose();

	const returning = await room_host(true, file);
	returning.services.resume_session(reviewer);
	await until(
		() =>
			returning.chat.messages.length === 4 &&
			returning.chat.phase === 'idle',
	);
	expect(returning.extensions.user.found.mention_title).toBe(
		'Room · release',
	);
	expect(returning.chat.messages[2].text).toContain('later');
	const messages = returning.store.history(id);
	expect(messages.map((message) => message.text)).toEqual([
		'ready?',
		'ready',
		'later',
	]);
	expect(messages[1].reply_to).toBe(messages[0].id);
	expect(returning.store.pending(reviewer)).toEqual([]);
	returning.dispose();
	const again = await room_host(true, file);
	again.services.resume_session(reviewer);
	await until(
		() =>
			again.extensions.user.found.mention_title === 'Room · release',
	);
	expect(again.chat.messages).toHaveLength(4);
	expect(again.store.outcomes(messages[2].id)).toEqual([
		{ recipient: reviewer, state: 'delivered' },
	]);
	again.services.new_session();
	expect(again.store.list(again.services.current_session())).toEqual(
		[],
	);
});

test.each([44, 110])(
	'live history follows a thread without taking queued mail at %i columns',
	async (width) => {
		const file = join(extension_workspace().cwd, 'state.db');
		const lead = await room_host(true, file);
		const peer = await room_host(true, file);
		const { keys, frame, gone } = await lead.render(width);
		const id = lead.services.current_session();
		const other = peer.services.current_session();
		await lead.room('release');
		const room = lead.store.active(id)!;
		lead.store.invite(room, {
			id: other,
			name: 'api',
			alias: 'api',
			kind: 'session',
			workspace: '/project',
		});
		await keys.typeText('keep my draft');
		const open = lead.room('history');
		await frame('Waiting for messages');

		const post = peer.store.post(
			room,
			other,
			'coordinator',
			'Ready?',
			[id],
			{ online: new Set([id]) },
		);

		await frame('Open · @api');
		keys.pressEnter();
		await frame('@coordinator: claimed');
		peer.store.post(room, id, 'api', 'Yes', [other], {
			reply_to: post.id,
			online: new Set([other]),
		});
		const detail = await frame('@api: claimed');
		expect(detail).toContain('Ready?');
		expect(detail).toContain('Yes');
		keys.pressEscape();
		expect(await frame('(2) @coordinator')).not.toContain('Open ·');
		keys.pressEscape();
		await open;
		await gone('Live messages');
		await frame('keep my draft');
		expect(lead.chat.messages).toEqual([]);
		expect(lead.store.outcomes(post.id)).toEqual([
			{ recipient: id, state: 'claimed' },
		]);
	},
);

test('switching sessions returns only unread room mail to pending', async () => {
	const host = await room_host();
	const { chat, services, store, room } = host;
	const id = services.current_session();
	const { frame, gone } = await host.render(100);
	await room('release');
	chat.queue_paused = () => true;
	await room('@coordinator still waiting');
	const open = room('history');
	await frame('Live messages');
	expect(chat.queue.items).toHaveLength(1);
	services.new_session();
	await open;
	await gone('Live messages');
	expect(chat.queue.items).toHaveLength(0);
	expect(store.pending(id)).toMatchObject([
		{ text: 'still waiting' },
	]);
	chat.queue_paused = undefined;
	services.resume_session(id);
	await until(() => chat.messages.length === 2);
	expect(chat.messages[0].text).toContain('still waiting');
	expect(store.pending(id)).toHaveLength(0);
});

test('an offline agent rejoins by its saved session ID, not a new agent with the same name', async () => {
	const file = join(extension_workspace().cwd, 'state.db');
	const owner = await room_host(true, file);
	owner.services.rename_session('lead');

	const original = owner.team.spawn({
		name: 'audit',
		task: 'inspect',
	});

	await until(() => original.status === 'idle');
	const parent = owner.services.current_session();
	const saved = owner.saves.session_of('audit');
	const close_owner = await invite_to_release(owner, 'audit');
	await close_owner();
	owner.dispose();
	const next = await room_host(true, file);
	next.services.resume_session(parent);

	const replacement = next.team.spawn({
		name: 'audit',
		task: 'other task',
	});

	await until(() => replacement.status === 'idle');
	expect(await next.room('@audit continue review')).toContain(
		'queued for reconnect',
	);
	expect(agent_chat(replacement)!.messages).toHaveLength(2);
	next.services.resume_session(saved);
	await until(() => next.chat.messages.length === 4);
	expect(next.chat.messages[0].text).toBe('inspect');
	expect(next.chat.messages[2].text).toContain('continue review');
	expect(await next.room('release')).toContain(
		'@audit · Agent · this session',
	);
});
