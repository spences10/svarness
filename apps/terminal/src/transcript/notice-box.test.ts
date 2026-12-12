import type { StartupNotice } from '@svarness/view';
import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import NoticeBox from './notice-box.svelte';

async function notice_frame(
	startup_notice: StartupNotice,
	width: number,
	notice?: string,
	peer?: string,
) {
	const ui = await testRender(NoticeBox, {
		width,
		height: 16,
		props: { notice, peer, startup_notice, theme: themes[0] },
	});

	try {
		await ui.renderOnce();

		return ui
			.captureCharFrame()
			.replace(/[│\s]+/g, ' ')
			.trim();
	} finally {
		await ui.dispose();
	}
}

for (const width of [36, 100]) {
	test(`a peer receipt shows its unread count at ${width} columns`, async () => {
		const peer = 'Peer message from "Ada": ::test';

		const frame = await notice_frame(
			{ text: '' },
			width,
			undefined,
			peer,
		);

		expect(frame).toContain('▸ 1 unread peer message');
		expect(frame).not.toContain(peer);
	});

	test(`reload callouts at ${width} columns keep the outcome and startup warnings visible`, async () => {
		const text = 'The credential file is not used.';

		for (const restored of [true, false]) {
			const frame = await notice_frame({ restored, text }, width);
			expect(frame).toContain(
				restored
					? 'Conversation restored.'
					: 'No saved conversation was found.',
			);
			expect(frame).toContain('settings and extensions.');
			expect(frame).toContain(text);
		}
	});
}

test('ordinary startup notices have no reload callout', async () => {
	expect(
		await notice_frame({ text: 'Credentials unavailable.' }, 60),
	).toBe('Credentials unavailable.');
	expect(await notice_frame({ text: '' }, 60)).toBe('');
});

test('clearing the notice also dismisses the reload callout', async () => {
	expect(
		await notice_frame({ restored: true, text: '' }, 60, ''),
	).toBe('');
});
