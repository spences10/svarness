import { badge_styles, themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import Gallery from './gallery.svelte';
import { frame_with } from './test/frames.ts';
import { click_on } from './transcript/test-transcript.ts';

test('gallery controls update the preview without closing expanded details', async () => {
	await using ui = await testRender(Gallery, {
		width: 120,
		height: 36,
	});

	ui.mockInput.pressArrow('right');
	const blocks = await frame_with(ui, 'Full log');
	await click_on(ui, blocks, 'Full log');
	ui.mockInput.pressKey('t');
	ui.mockInput.pressKey('w');
	const frame = await frame_with(ui, `${themes[1].name} · 44 cols`);
	expect(frame).toContain('The long text goes here.');
	expect(frame).toContain('Steps done');
	await click_on(ui, frame, 'Live');
	expect(await frame_with(ui, 'sum.test.ts')).toContain(
		'jobs complete',
	);
});

test('narrow gallery wraps between pages and previews badge styles', async () => {
	await using ui = await testRender(Gallery, {
		width: 40,
		height: 16,
	});

	ui.mockInput.pressKey('b');
	const frame = await frame_with(ui, badge_styles[1].label);
	expect(frame).toContain(' Passed  ·');
	ui.mockInput.pressArrow('left');
	const notices = await frame_with(ui, 'Workspace checks');
	expect(notices).toContain('Failure log');
});
