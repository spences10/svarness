import { brand_text, themes } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import Header from './header.svelte';
import { retry_frame_waits } from './test-frames.ts';

async function row(width: number, label: string, auto = true) {
	const ui = retry_frame_waits(
		await testRender(Header, {
			width,
			height: 1,
			props: { theme: themes[0], auto, label },
		}),
	);

	try {
		await ui.renderOnce();

		return ui.captureCharFrame().split('\n')[0].trimEnd();
	} finally {
		await ui.dispose();
	}
}

test('the header names the brand and the edit mode on the left and the model on the right', async () => {
	const wide = await row(80, 'DeepSeek V4.1 Flash');

	expect(wide).toStartWith(`${brand_text} · Auto-apply edits`);
	expect(wide).toEndWith('DeepSeek V4.1 Flash');
	expect(await row(80, 'x', false)).toContain('Ask before edits');
});

test('on a narrow terminal the model name gives up columns before the mode does', async () => {
	const narrow = await row(40, 'DeepSeek V4.1 Flash Ultra-fast');

	expect(narrow).toStartWith(`${brand_text} · Auto-apply edits`);
	expect(narrow).toContain('…');
	expect(narrow.length).toBeLessThanOrEqual(40);
});
