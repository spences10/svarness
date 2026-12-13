import { Conversation } from '@svarness/core';
import { oauth_session } from '@svarness/mcp/testing';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import { mcp as mcp_extension } from './index.ts';

test.each([60, 120])(
	'/mcp login takes the pasted address and connects (%i wide)',
	async (width) => {
		const { session } = await oauth_session();
		let page = '';

		const open_url = async (url: string) => {
			page = url;

			return false;
		};

		const conversation = new Conversation({
			model: { async reply() {} },
		});

		onTestFinished(() => conversation.dispose());

		const ui = retry_frame_waits(
			await testRender(App, {
				width,
				height: 24,
				kittyKeyboard: true,
				props: {
					conversation,
					mode: 'Offline fixture',
					extensions: [
						{
							extension: mcp_extension,
							state: { session, open_url },
						},
					],
				},
			}),
		);

		onTestFinished(() => ui.renderer.destroy());

		// The picker types `/mcp `, then Enter runs it.
		await ui.mockInput.typeText('/mcp');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((f) => f.includes('/mcp  '));
		ui.mockInput.pressEnter();
		await ui.waitForFrame((f) => f.includes('needs sign-in'));

		await ui.mockInput.typeText('/mcp login remote');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((f) =>
			f.includes('Enter submit · Esc cancel'),
		);

		// A browser on another machine cannot follow the loopback redirect.
		const answer = await fetch(page, { redirect: 'manual' });
		await ui.mockInput.typeText(answer.headers.get('location')!);
		ui.mockInput.pressEnter();

		await ui.waitForFrame((f) =>
			f.includes('Signed in · remote (user): connected, 1 tool.'),
		);
		expect(session.tools().map((t) => t.name)).toEqual([
			'mcp__remote__echo',
		]);
	},
);
