import { Conversation, type ChatModel } from '@svarness/core';
import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test-frames';
import { sandbox as sandbox_extension } from '.';
import { SandboxSetup } from './setup';

const quiet: ChatModel = { async reply() {} };
let dir: string;

afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function screen(setup: SandboxSetup, width: number) {
	return retry_frame_waits(
		await testRender(App, {
			width,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: new Conversation({ model: quiet }),
				mode: 'Offline fixture',
				extensions: [{ extension: sandbox_extension, state: setup }],
			},
		}),
	);
}

for (const width of [60, 120])
	test(`/sandbox key takes a key as dots and stores it (${width} wide)`, async () => {
		dir = mkdtempSync(join(tmpdir(), 'svarness-sandbox-app-'));

		const setup = new SandboxSetup({
			auth_path: join(dir, 'auth.json'),
			cwd: dir,
		});

		const ui = await screen(setup, width);

		await ui.mockInput.typeText('/sandbox key daytona');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((f) => f.includes('Sandbox key · Daytona'));

		await ui.mockInput.typeText('dtn_secret');

		const typed = await ui.waitForFrame((f) => f.includes('•'));

		expect(typed).not.toContain('dtn_secret');

		ui.mockInput.pressEnter();

		const saved = await ui.waitForFrame((f) =>
			f.includes('Saved the Daytona key'),
		);

		expect(saved).not.toContain('dtn_secret');
		expect(setup.keys()).toEqual({ daytona: 'dtn_secret' });
		ui.renderer.destroy();
	});
