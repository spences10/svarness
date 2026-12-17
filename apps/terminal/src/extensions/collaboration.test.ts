import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { room_host } from '../test/room.ts';

test.each([44, 110])(
	'invite and message an agent from the composer at %i columns',
	async (width) => {
		const { chat, render, team } = await room_host();
		const api = team.spawn({ name: 'api', task: 'check' });
		await until(() => api.status === 'idle');

		const { keys, frame } = await render(width);

		const command = async (args: string) => {
			await keys.typeText('/room ' + args);
			keys.pressEnter();
		};

		await command('release');
		await frame('Room: release');
		await command('invite');
		await frame('Invite to release');
		keys.pressEnter();
		await frame('@api · Agent');
		await command('@api Check the signature');
		await frame('@api: sent');
		expect(api.conversation.messages.at(-2)?.text).toBe(
			'[Room release · @api] @coordinator: Check the signature',
		);
		expect(chat.messages).toHaveLength(0);
	},
);

test.each([44, 110])(
	'manage rooms without creating one called list at %i columns',
	async (width) => {
		const host = await room_host();
		const { extensions, team, room } = host;

		const { keys, frame, gone } = await host.render(width);

		const active = () => extensions.rooms?.active();

		async function choose(label: string) {
			await keys.typeText(label);
			await frame('› ' + label);
			keys.pressEnter();
		}

		await keys.typeText('/room list');
		keys.pressEnter();
		await frame('› Create room');
		expect(active()).toBeUndefined();
		keys.pressEnter();
		await frame('Room name');
		await keys.typeText('release');
		keys.pressEnter();
		await frame('Room · release');
		team.spawn({ name: 'api', task: 'check' });

		const open = async () => {
			await keys.typeText('/room');
			await frame('› /room');
			keys.pressEnter();
			await frame('Create room');
		};

		await open();
		expect(await frame('release · active')).not.toContain('list ·');
		await choose('Invite agent');
		await frame('Invite to release');
		keys.pressEnter();
		await frame('@api · Agent');
		await open();
		await choose('Remove member');
		await frame('Remove from release');
		keys.pressEnter();
		await gone('Remove from release');
		expect(await room('members')).not.toContain('@api');
		await room('docs');
		await frame('Room · docs');
		await open();
		await choose('release');
		await frame('Room · release');
		await open();
		await choose('Rename room');
		await frame('Rename room');
		await keys.typeText('-two');
		keys.pressEnter();
		await frame('Room · release-two');
		await open();
		await choose('Leave room');
		await gone('Room · release-two');
		expect(active()).toBeUndefined();
		await open();
		await choose('release-two');
		await frame('Room · release-two');
		await open();
		await choose('Delete room');
		await frame('Deleted room release-two');
		await open();
		expect(await frame('docs · 1 in room')).not.toContain(
			'release-two ·',
		);
		keys.pressEscape();
		await gone('Create room');
		expect(active()).toBeUndefined();
	},
);

test('a broadcast reaches only selected IDs and switching sessions changes the roster', async () => {
	const owner = await room_host();
	const one = await room_host();
	const two = await room_host();
	const other = await room_host();

	for (const host of [owner, one, two, other]) {
		host.services.rename_session('same');
		host.connect();
	}

	const { room, services } = owner;
	const { keys, frame, gone } = await owner.render(110);

	async function add(host: typeof owner, alias: string) {
		const id = host.services.current_session();
		const short = id.slice(0, 8);
		const result = room('invite');
		await frame('Invite to release');
		await keys.typeText(short);
		const row = await frame(short);
		expect(row).not.toContain(id);
		expect(row).not.toContain('@same · Session · same');
		keys.pressEnter();
		const roster = await result;
		expect(roster).toContain(`@${alias} · Session`);
		expect(roster).toContain(short);
		expect(roster).not.toContain(id);
		await gone('Invite to release');
	}

	await room('release');
	await add(one, 'same');
	await add(two, 'same-2');
	expect(await room('@same-2 hello')).toContain('@same-2: sent');
	await until(() => two.chat.messages.length === 2);
	expect(one.chat.messages).toHaveLength(0);
	await room('docs');
	expect(await room('@same hello')).toContain('No @same in docs');
	await room('release');
	await room('@all broadcast');
	await until(
		() =>
			one.chat.messages.length === 2 &&
			two.chat.messages.length === 4 &&
			owner.chat.messages.length === 2,
	);
	expect(other.chat.messages).toHaveLength(0);
	expect(await room('remove @same')).not.toContain('@same · Session');
	one.extensions.team!.peers!.close();
	expect(await room('@same test')).toContain('No @same in release');
	two.extensions.team!.peers!.close();
	expect(await room('@all retry')).toContain(
		'@same-2: queued for reconnect',
	);
	await until(
		() =>
			owner.chat.messages.length === 4 && owner.chat.phase === 'idle',
	);
	services.new_session();
	expect(await room('members')).toContain('Open a room');
});
