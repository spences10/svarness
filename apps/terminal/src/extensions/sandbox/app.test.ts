import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import { SandboxSetup } from '@svarness/sandbox';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { afterEach, expect, test } from 'vite-plus/test';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import { sandbox, start_extensions } from '../index.ts';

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
				extensions: start_extensions(
					{ auth_path: join(dir, 'auth.json'), cwd: dir },
					[sandbox],
					{ sandbox: setup },
				),
			},
		}),
	);
}

for (const width of [60, 120])
	test(`reload scopes the recovery picker; /sandbox clean does not (${width} wide)`, async () => {
		dir = mkdtempSync(join(tmpdir(), 'svarness-sandbox-app-'));

		const setup = new SandboxSetup({
			auth_path: join(dir, 'auth.json'),
			cwd: dir,
			session: () => 'one',
		});

		const scans: (string | undefined)[] = [];

		setup.left_over = async (session) => {
			scans.push(session);

			const agent = session === 'one' ? 'mine' : 'theirs';

			return {
				sandboxes: [
					{
						provider: 'daytona',
						label: 'Daytona',
						name: agent,
						agent,
					},
				],
				failed: [],
			};
		};

		const deleted: string[] = [];
		setup.remove = async (selected) => {
			deleted.push(...selected.map((s) => s.agent));

			return {
				deleted: selected.length,
				branches: ['agents/theirs'],
				kept: [],
			};
		};

		const ui = await screen(setup, width);

		try {
			await ui.waitForFrame((f) => f.includes('delete mine'));
			ui.mockInput.pressEscape();
			await ui.waitForFrame((f) => !f.includes('delete mine'));
			await ui.mockInput.typeText('/sandbox clean');
			ui.mockInput.pressEnter();
			await ui.waitForFrame((f) => f.includes('delete theirs'));
			ui.mockInput.pressEnter();
			await ui.waitForFrame((f) =>
				f.includes('Deleted 1 sandbox; changes on agents/theirs.'),
			);
			expect(scans).toEqual(['one', undefined]);
			expect(deleted).toEqual(['theirs']);
		} finally {
			ui.renderer.destroy();
		}
	});

test('the Left-over sandbox prompt setting stops the panel at start', async () => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-sandbox-app-'));
	let scans = 0;

	const mounted = async (prompt: boolean) => {
		const setup = new SandboxSetup({
			auth_path: join(dir, 'auth.json'),
			cwd: dir,
			session: () => 'one',
			sandbox_prompt: () => prompt,
		});

		setup.left_over = async () => {
			scans += 1;

			return { sandboxes: [], failed: [] };
		};

		const ui = await screen(setup, 80);
		ui.renderer.destroy();
	};

	await mounted(false);
	expect(scans).toBe(0);
	await mounted(true);
	expect(scans).toBe(1);
});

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

		const frame = await ui.waitForFrame((f) =>
			f.includes('Sandbox key · Daytona'),
		);

		expect(
			frame.match(/╭[^\n]*Sandbox key · Daytona[^\n]*╮/)?.[0],
		).toHaveLength(Math.min(72, width));

		await ui.mockInput.typeText('dtn_');
		await ui.mockInput.pasteBracketedText('se\ncret ');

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
