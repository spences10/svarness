import { capabilities_summary } from '@svarness/app/commands/commands';
import { run_command } from '@svarness/app/commands/run';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Questions } from '@svarness/app/questions';
import { Conversation } from '@svarness/core';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import { retry_frame_waits } from '../test/frames.ts';
import {
	extension_tools,
	MountedExtensions,
	session_commands,
	start_extensions,
} from './index.ts';

const conversation = () =>
	new Conversation({ model: { async reply() {} } });

test('the host exposes /extensions and questions with no extensions installed', async () => {
	using tmp = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-empty-'),
	);

	const live = {
		cwd: tmp.path,
		auth_path: join(tmp.path, 'auth.json'),
	};

	const settings = new Settings();
	const questions = new Questions();

	const runtime = start_extensions({
		...live,
		questions,
		extensions: settings.extensions,
	});

	await runtime.user.ready;
	expect(settings.extensions.list).toEqual([]);
	expect(runtime.team).toBeUndefined();
	expect(runtime.user.found.workflows).toBeUndefined();
	expect(runtime.user.found.sandbox).toBeUndefined();
	expect(runtime.questions).toBe(questions);
	expect(extension_tools(runtime)).toEqual([]);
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

		await expect(
			run_command(
				'/extensions',
				chat,
				settings,
				undefined,
				undefined,
				extensions,
			),
		).resolves.toMatchObject({
			kind: 'message',
			text: expect.stringContaining(
				'No extensions of your own are loaded.',
			),
		});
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

		const extensions = start_extensions({
			cwd: tmp.path,
			auth_path: join(tmp.path, 'auth.json'),
			questions: new Questions(),
		});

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
