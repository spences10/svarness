import { team_header } from '@svarness/core';
import { themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import { frame_with } from '../../test/frames.ts';
import NoticeBox from '../notice-box.svelte';
import { click_on, render_transcript } from '../test-transcript.ts';

test('a marker-only legacy report cannot hide the next user message', async () => {
	const header = team_header('m1', 'result', 'agent "a"');

	await using ui = await render_transcript({
		width: 80,
		height: 24,
		kitty: false,
		messages: [
			{
				role: 'user',
				text: `${header}\n::check\n\nShow my question?`,
			},
		],
	});

	const frame = await ui.frame('Show my question?');
	expect(frame).toContain('::check');
	expect(frame).not.toContain('▸ Result from agent');
});

test.each([44, 110])(
	'pending peer mail opens as plain text at %i columns',
	async (width) => {
		await using ui = await testRender(NoticeBox, {
			width,
			height: 14,
			props: {
				peer: 'Ada · /other: ::check <fake>\nRex · /other: ::check <fake>',
				theme: themes[0],
			},
		});

		const closed = await frame_with(ui, '2 unread peer messages');
		expect(closed).not.toContain('::check');
		await click_on(ui, closed, 'unread peer');

		const open = await frame_with(ui, 'Rex');
		expect(open).toContain('::check');
		expect(open).toContain('▾ 2 unread peer messages');
		expect(open).toContain('/other');
		expect(open).toContain('Ada');
	},
);
