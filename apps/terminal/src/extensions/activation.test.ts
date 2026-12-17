import { capabilities_summary } from '@svarness/app/commands/commands';
import { run_command } from '@svarness/app/commands/run';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Questions } from '@svarness/ask-user';
import { Conversation } from '@svarness/core';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import { retry_frame_waits } from '../test/frames.ts';
import { settings_store } from '../test/settings.ts';
import {
	ask_user,
	extension_tools,
	extensions as bundles,
	MountedExtensions,
	session_commands,
	start_extensions,
} from './index.ts';

const conversation = () =>
	new Conversation({ model: { async reply() {} } });

test('switches gate startup, tools, advertised and typed commands, not the question channel', async () => {
	using tmp = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-switches-'),
	);

	const store = settings_store();
	const first = new Settings(store);

	const live = {
		cwd: tmp.path,
		auth_path: join(tmp.path, 'auth.json'),
	};

	const ids = [
		'agents',
		'ask-user',
		'collaboration',
		...bundles
			.filter((bundle) => 'files' in bundle)
			.map(({ id }) => id),
		'mcp',
		'sandbox',
		'talk',
		'workflow',
	].sort();

	for (const id of ids) {
		first.extensions.add(id, id, id);
		first.extensions.toggle(id);
	}

	const settings = new Settings(store);
	const questions = new Questions();

	const runtime = start_extensions({
		...live,
		questions,
		extensions: settings.extensions,
	});

	await runtime.user.ready;
	expect(
		settings.extensions.list.map((row) => row.id).sort(),
	).toEqual(ids);
	expect(runtime.team).toBeUndefined();
	expect(runtime.workflows).toBeUndefined();
	expect(runtime.mcp).toBeUndefined();
	expect(runtime.sandbox).toBeUndefined();
	expect(runtime.questions).toBe(questions);
	expect(extension_tools(runtime)).toEqual([]);
	settings.extensions.toggle('ask-user');
	expect(extension_tools(runtime).map((tool) => tool.name)).toEqual([
		'ask_user',
	]);
	const chat = conversation();

	const extensions = new MountedExtensions(runtime, {
		open_panel: () => {
			throw new Error('Unexpected panel');
		},
		report: () => {},
	});

	try {
		const prompt = capabilities_summary(extensions.commands);
		expect(prompt).toContain('/extensions');

		for (const name of [
			'agents',
			'room',
			'mcp',
			'sandbox',
			'talk',
			'eval',
		]) {
			expect(prompt).not.toContain(`/${name}`);
			await expect(
				run_command(
					`/${name}`,
					chat,
					settings,
					undefined,
					undefined,
					extensions,
				),
			).rejects.toThrow(`Unknown command /${name}`);
		}
	} finally {
		extensions.dispose();
		chat.dispose();
	}
});

test.each([42, 110])(
	'a command registered after mount completes, prompts and returns to the draft at %i columns',
	async (width) => {
		using tmp = mkdtempDisposableSync(
			join(tmpdir(), 'svarness-command-'),
		);

		const chat = conversation();

		const extensions = start_extensions(
			{
				cwd: tmp.path,
				auth_path: join(tmp.path, 'auth.json'),
				questions: new Questions(),
			},
			[ask_user],
		);

		const ui = retry_frame_waits(
			await testRender(App, {
				width,
				height: 24,
				kittyKeyboard: true,
				props: { conversation: chat, extensions, mode: 'Test' },
			}),
		);

		const keys = ui.mockInput;

		const frame = (text: string) =>
			ui.waitForFrame((s) => s.includes(text));

		try {
			await keys.typeText('/');
			await frame('› /help');
			await extensions.user.found.register((api) =>
				api.register_command({
					name: 'greet',
					description: 'Greet someone',
					takes_args: true,
					async run(args, { ui }) {
						const name = await ui.input('Who to greet?');

						return name ? `${args}, ${name}!` : 'No greeting';
					},
				}),
			);
			expect(
				capabilities_summary(session_commands(extensions)),
			).toContain('/greet');
			await keys.typeText('gre');
			await frame('› /greet');
			keys.pressEnter();
			await ui.waitForFrame(
				(s) => s.includes('/greet') && !s.includes('› /greet'),
			);
			await keys.typeText('Hello');
			keys.pressEnter();
			await frame('Your answer…');
			await keys.typeText('Scott');
			keys.pressEnter();
			await frame('Hello, Scott!');
			await keys.typeText('/greet Again');
			keys.pressEnter();
			await frame('Your answer…');
			keys.pressEscape();
			await frame('No greeting');
			expect(chat.messages).toEqual([]);
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	},
);
