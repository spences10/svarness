import { Conversation } from '@svarness/core';
import type {
	ExtensionComposer,
	ExtensionKeyEvent,
} from '@svarness/domain/extension-api';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import { frame_with } from '../test/frames.ts';
import { ask_user, start_extensions } from './index.ts';

test.each([44, 110])(
	'public command and key handlers edit a focused draft at %i columns',
	async (width) => {
		const extensions = start_extensions(
			{ cwd: process.cwd(), auth_path: 'auth.json' },
			[ask_user],
		);

		const slot = extensions.user;

		const session = new AbortController();
		slot.session_signal = () => session.signal;
		const seen: ExtensionKeyEvent[] = [];
		let draft: ExtensionComposer | undefined;

		await slot.found.register((api) => {
			api.register_command({
				name: 'keep',
				description: 'Keep this command for editing',
				run(_args, ctx) {
					draft = ctx.composer;
					draft?.set('/keep', 0);

					return 'Draft kept';
				},
			});
			api.on('key', (event, ctx) => {
				seen.push(event);

				if (event.name !== 'z') return;
				ctx.set_status(event.kind === 'release' ? '' : 'Holding');

				if (event.kind === 'press') ctx.composer?.insert('犬');

				return true;
			});
		});

		const conversation = new Conversation({
			model: { async reply() {} },
		});

		const ui = await testRender(App, {
			width,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation,
				mode: 'Test',
				extensions,
			},
		});

		const keys = ui.mockInput;

		try {
			await keys.typeText('/keep');
			keys.pressEnter();
			await frame_with(ui, 'Draft kept');
			expect(draft?.text()).toBe('/keep');
			expect(draft?.caret()).toBe(0);

			draft!.set('🦉猫x', 3);
			seen.length = 0;
			keys.pressKey('\x1b[122;1:3u'); // orphan release
			keys.pressKey('z');
			keys.pressKey('\x1b[122;1:2u');
			await frame_with(ui, 'Holding');
			keys.pressKey('\x1b[122;1:3u');

			const frame = await ui.waitForFrame(
				(s) => !s.includes('Holding'),
			);

			expect(frame).toContain('🦉猫犬x');
			expect(draft!.caret()).toBe(4);
			expect(seen).toEqual(
				['press', 'repeat', 'release'].map((kind) => ({
					kind,
					name: 'z',
					ctrl: false,
					meta: false,
					shift: false,
				})),
			);

			session.abort();
			draft!.set('stale');
			expect(draft!.text()).toBe('');
			keys.pressKey('!');
			await frame_with(ui, '🦉猫犬!x');
		} finally {
			await ui.dispose();
			conversation.dispose();
		}
	},
);
