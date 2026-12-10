import { Conversation, type ChatModel } from '@svarness/core';
import { McpSession, type McpSignInUi } from '@svarness/mcp';
import {
	start_fake_oauth_server,
	type FakeOAuthServer,
} from '@svarness/mcp/testing';
import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import { mcp as mcp_extension } from './index.ts';

const quiet: ChatModel = { async reply() {} };
let dir: string;
let server: FakeOAuthServer;

afterEach(async () => {
	await server.stop();
	rmSync(dir, { recursive: true, force: true });
});

// A session that keeps the sign-in page it was given, as the browser would.
class Watched extends McpSession {
	page = '';

	override sign_in(name: string, ui: McpSignInUi) {
		return super.sign_in(name, {
			...ui,
			open: (url) => {
				this.page = url;
				ui.open(url);
			},
		});
	}
}

for (const width of [60, 120])
	test(`/mcp login takes the pasted address and connects (${width} wide)`, async () => {
		dir = mkdtempSync(join(tmpdir(), 'svarness-mcp-app-'));
		server = await start_fake_oauth_server();
		writeFileSync(
			join(dir, 'mcp.json'),
			JSON.stringify({ mcpServers: { remote: { url: server.url } } }),
		);

		const session = new Watched({
			cwd: dir,
			files: {
				user: join(dir, 'mcp.json'),
				project: join(dir, 'none.json'),
			},
			env: {},
			oauth_path: join(dir, 'mcp-auth.json'),
		});

		await session.start();

		const ui = retry_frame_waits(
			await testRender(App, {
				width,
				height: 24,
				kittyKeyboard: true,
				props: {
					conversation: new Conversation({ model: quiet }),
					mode: 'Offline fixture',
					extensions: [
						{
							extension: mcp_extension,
							// No browser here: the test plays it.
							state: { session, open_url: async () => false },
						},
					],
				},
			}),
		);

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

		// The browser on another machine: it ends on the loopback address.
		const answer = await fetch(session.page, { redirect: 'manual' });

		await ui.mockInput.typeText(answer.headers.get('location')!);
		ui.mockInput.pressEnter();

		await ui.waitForFrame((f) =>
			f.includes('Signed in · remote (user): connected, 1 tool.'),
		);
		expect(session.tools().map((t) => t.name)).toEqual([
			'mcp__remote__echo',
		]);
		ui.renderer.destroy();
		await session.stop();
	});
