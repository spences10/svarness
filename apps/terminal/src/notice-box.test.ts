import { themes } from '@svarness/view';
import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import type { StartupNotice } from './notice';
import NoticeBox from './notice-box.svelte';

async function notice_frame(
	startup_notice: StartupNotice,
	width: number,
	notice?: string,
) {
	const ui = await testRender(NoticeBox, {
		width,
		height: 16,
		props: { notice, startup_notice, theme: themes[0] },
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
	test(`reload callouts at ${width} columns keep the outcome and startup warnings visible`, async () => {
		const text = 'Guardrails policy not loaded.';

		for (const restored of [true, false]) {
			const frame = await notice_frame({ restored, text }, width);
			expect(frame).toContain(
				restored
					? 'Conversation restored.'
					: 'No saved conversation was found.',
			);
			expect(frame).toContain('settings, extensions and guardrails.');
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
