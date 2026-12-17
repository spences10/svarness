import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import { run_call } from '@svarness/model';
import { until } from '@svarness/test-support';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { render_extension } from '../test/extensions.ts';
import { agents, collaboration, start_extensions } from './index.ts';

async function room_host() {
	const { chat, session, close } = open_test_session();
	const { services } = session;

	const extensions = start_extensions(
		{ cwd: services.workspace, auth_path: '' },
		[agents, collaboration],
	);

	const { user, team } = extensions;
	team!.bind({ parent: { model: { async reply() {} } } });
	user.command_host = {
		chat,
		settings: new Settings(),
		session: () => services.current_session(),
		team,
		run_call,
	};
	user.session_signal = () => services.session_signal!();
	onTestFinished(() => {
		team!.peers?.close();
		user.found.dispose();
		close();
	});
	await user.ready;

	return {
		chat,
		services,
		extensions,
		team: team!.team!,
		connect: () => team!.connect(chat, services),
		room: async (args: string) => {
			const result = await user.run('room', args);

			return result.kind === 'message' ? result.text : '';
		},
	};
}

test.each([44, 110])(
	'invite and message an agent from the composer at %i columns',
	async (width) => {
		const { chat, extensions, team } = await room_host();
		const api = team.spawn({ name: 'api', task: 'check' });
		await until(() => api.status === 'idle');

		const { keys, frame } = await render_extension(extensions, width);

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
			'[Room release · @api] Check the signature',
		);
		expect(chat.messages).toHaveLength(0);
	},
);

test('a room targets selected session IDs and keeps membership local to its owner', async () => {
	const owner = await room_host();
	const one = await room_host();
	const two = await room_host();
	const other = await room_host();

	for (const host of [owner, one, two, other]) {
		host.services.rename_session('same');
		host.connect();
	}

	const { room, services, extensions } = owner;

	const { keys, frame, gone } = await render_extension(
		extensions,
		110,
	);

	async function add(host: typeof owner, alias: string) {
		const id = host.services.current_session();
		const result = room('invite');
		await frame('Invite to release');
		await keys.typeText(id);
		await frame(id);
		keys.pressEnter();
		expect(await result).toContain(
			`@${alias} · Session · same · ${id}`,
		);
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
		'@same-2: Recipient is not online',
	);
	await until(
		() =>
			owner.chat.messages.length === 4 && owner.chat.phase === 'idle',
	);
	services.new_session();
	expect(await room('')).toContain('Open a room');
});
