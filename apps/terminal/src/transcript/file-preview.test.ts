import { Settings } from '@svarness/app/settings/settings.svelte';
import { test_services } from '@svarness/app/test/services';
import { file_previews } from '@svarness/app/transcript/file-preview';
import { set_link_root } from '@svarness/app/transcript/link-href';
import { Conversation } from '@svarness/core';
import { create_workspace_tools } from '@svarness/local';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { render_app } from '../test/app.ts';
import { frame_with } from '../test/frames.ts';
import { image_files, real_png } from '../test/image.ts';
import { click_on } from './test-transcript.ts';

async function previews(width: number) {
	const { dir, write } = image_files();
	mkdirSync(join(dir, 'docs'));
	write('docs/chart.png', real_png());
	write('docs/guide.md', '![Diagram](chart.png)');
	set_link_root(dir);
	onTestFinished(() => set_link_root(''));
	const tools = await create_workspace_tools(dir);
	const chat = new Conversation({ model: { async reply() {} } });
	chat.restore([
		{
			role: 'assistant',
			text: '[chart](docs/chart.png) [guide](docs/guide.md)',
		},
	]);
	const settings = new Settings();
	settings.reduce_motion = 'on';

	const ui = await render_app(chat, {
		width,
		cwd: dir,
		settings,
		services: test_services({
			workspace: dir,
			list_files: (path, signal) => tools.list_files(path, signal!),
			...file_previews(tools),
		}),
	});

	return { ui, settings };
}

test.each([48, 132])(
	'file links and @ previews display image files at %i columns',
	async (width) => {
		const { ui, settings } = await previews(width);
		await click_on(ui, await frame_with(ui, 'chart'), 'chart');
		const panel = await frame_with(ui, '▄▄');
		expect(panel).toContain('File preview');
		ui.mockInput.pressEscape();
		await ui.waitForFrame((frame) => !frame.includes('File preview'));
		await ui.mockInput.typeText('@chart');
		const picker = await frame_with(ui, '› chart.png');
		expect(picker).not.toContain('▄▄');
		ui.mockInput.pressKey('g', { ctrl: true });
		await frame_with(ui, '▄▄');
		settings.images_files = 'off';
		await frame_with(ui, '[image: docs/chart.png]');
	},
);

test('Markdown previews resolve images beside the file and keep Tab source', async () => {
	const { ui, settings } = await previews(120);
	await click_on(ui, await frame_with(ui, 'guide'), 'guide');
	await frame_with(ui, '▄▄');
	settings.images_files = 'off';
	await frame_with(ui, '[image: Diagram]');
	ui.mockInput.pressTab();
	await frame_with(ui, '![Diagram](chart.png)');
});
