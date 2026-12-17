import { agent_chat } from '@svarness/app/agent/agent.svelte';
import { until } from '@svarness/test-support';
import { expect } from 'vite-plus/test';
import { room_host, room_test as test } from '../test/room.ts';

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
		expect(agent_chat(api)!.messages.at(-2)?.text).toBe(
			'[Room release · @api] @coordinator: Check the signature',
		);
		expect(chat.messages).toHaveLength(0);
	},
);

test.each([44, 110])(
	'fuzzy mentions route a draft to an agent or room without sending a file at %i columns',
	async (width) => {
		const host = await room_host();
		const { team, chat, services, room } = host;
		services.list_files = async () => ({
			entries: ['messaging-tests.ts'],
			omitted: false,
		});

		const agent = team.spawn({
			name: 'messaging-tests',
			task: 'wait',
		});

		await until(() => agent.status === 'idle');

		const { keys, frame, gone } = await host.render(width);

		await keys.typeText('hi @msgtest');
		const options = await frame('Agent · messaging-tests');
		expect(options).toContain('messaging-tests.ts');
		keys.pressTab();
		await frame('To · Agent · messaging-tests');
		expect(agent_chat(agent)!.messages).toHaveLength(2);
		await keys.typeText('there');
		keys.pressEnter();
		await frame('Sent to Agent · messaging-tests');
		expect(agent_chat(agent)!.messages.at(-2)?.text).toBe('hi there');
		expect(chat.messages).toHaveLength(0);
		await room('release');
		await keys.typeText('@all');
		await frame('Room · all');
		keys.pressEnter();
		await frame('/room @all');
		await gone('Room · all');
		await keys.typeText('notify');
		keys.pressEnter();
		await until(() => chat.messages.length === 2);
		expect(chat.messages[0].text).toBe(
			'[Room release · @all] @coordinator: notify',
		);
		expect(agent_chat(agent)!.messages).toHaveLength(4);
	},
);

test.each([44, 110])(
	'manage rooms without creating one called list at %i columns',
	async (width) => {
		const host = await room_host();
		const { extensions, team, room } = host;

		const { keys, frame, gone } = await host.render(width);

		const active = () => extensions.user.found.mention_title;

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

test('without Collaboration, the same agent name only completes a file', async () => {
	const host = await room_host(false);
	host.services.list_files = async () => ({
		entries: ['review'],
		omitted: false,
	});
	host.team.spawn({ name: 'review', task: 'wait' });

	const { keys, frame } = await host.render(80);

	await keys.typeText('@review');
	const picker = await frame('› review');
	expect(picker).not.toContain('Agent · review');
	keys.pressEnter();
	await frame('References ·');
	keys.pressEnter();
	await until(() => host.chat.messages.length === 2);
	expect(host.chat.messages[0].text).toBe('@review');
});

test('a room completes invited aliases without suggesting unrelated agents', async () => {
	const host = await room_host();

	const { keys, frame } = await host.render(90);

	host.team.spawn({ name: 'build', task: 'wait' });
	await host.room('release');
	const invite = host.room('invite api');
	await frame('Invite to release');
	keys.pressEnter();
	await invite;
	host.team.spawn({ name: 'unrelated', task: 'wait' });
	await keys.typeText('/room @');
	const picker = await frame('Room · api');
	expect(picker).toContain('Room · coordinator');
	expect(picker).toContain('Room · all');
	expect(picker).not.toContain('unrelated');
	await keys.typeText('ap');
	await frame('› Room · api');
	keys.pressTab();
	await frame('/room @api');
	await keys.typeText('check');
	keys.pressEnter();
	await frame('@api: sent');
});

test('selecting a session uses its ID even if a file and another session have the same name', async () => {
	const owner = await room_host();
	const one = await room_host();
	const two = await room_host();

	for (const host of [owner, one, two]) {
		host.services.rename_session('same-name');
		host.connect();
	}

	owner.services.list_files = async () => ({
		entries: ['same-name'],
		omitted: false,
	});

	const { keys, frame } = await owner.render(110);

	await keys.typeText('@smenm');
	const id = two.services.current_session().slice(0, 8);
	const options = await frame(id);

	expect(options).toContain('same-name');

	if (!options.includes('› Session · same-name  ' + id))
		keys.pressArrow('down');
	await frame('› Session · same-name  ' + id);
	keys.pressEnter();
	await frame('To · Session · same-name · ' + id);
	await keys.typeText('hello');
	keys.pressEnter();
	await frame('Sent to Session · same-name');
	await until(() => two.chat.messages.length === 2);
	expect(two.chat.messages[0].text).toContain('hello');
	expect(one.chat.messages).toHaveLength(0);
	expect(owner.chat.messages).toHaveLength(0);
	two.extensions.team!.peers!.close();
	await keys.typeText('@same-name');
	await frame('› Session · same-name');
	keys.pressEnter();
	await frame('To · Session · same-name');
	one.extensions.team!.peers!.close();
	await keys.typeText('keep this');
	keys.pressEnter();
	const failed = await frame('Recipient is not online');
	expect(failed).toContain('@same-name keep this');
	expect(owner.chat.messages).toHaveLength(0);
});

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

test('room discovery respects denials and rewrites of a large session list', async () => {
	const host = await room_host();
	const command = host.extensions.user.command_host!;
	const signal = host.services.session_signal!();

	const targets = () =>
		host.extensions.user.found.mentions!.targets(false, signal);

	host.connect();

	const peers = Array.from({ length: 10 }, (_, i) => ({
		id: crypto.randomUUID(),
		name: 'reviewer-' + i,
		workspace: '/' + 'x'.repeat(4000),
	}));

	const list = host.slot
		.tools()
		.find((tool) => tool.name === 'session_list')!;

	host.slot.peers!.tools = () => [
		{ ...list, run: async () => ({ text: JSON.stringify(peers) }) },
	];
	command.hooks = () => ({ before: async () => 'hidden' });
	expect(await targets()).toEqual([]);

	command.hooks = () => ({
		async after(_, result) {
			return JSON.stringify(JSON.parse(result.text).slice(-1));
		},
	});
	expect(await targets()).toMatchObject([{ name: 'reviewer-9' }]);
});
