import { brand_text, themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import Header from './header.svelte';
import { retry_frame_waits } from './test-frames.ts';

async function row(width: number, label: string, check?: string) {
	const ui = retry_frame_waits(
		await testRender(Header, {
			width,
			height: 1,
			props: { theme: themes[0], check, label },
		}),
	);

	try {
		await ui.renderOnce();

		return ui.captureCharFrame().split('\n')[0].trimEnd();
	} finally {
		await ui.dispose();
	}
}

test('the header names the brand and the check on the left and the model on the right', async () => {
	const wide = await row(80, 'DeepSeek V4.1 Flash', 'pnpm test');

	expect(wide).toStartWith(`${brand_text} · check pnpm test`);
	expect(wide).toEndWith('DeepSeek V4.1 Flash');
	expect(await row(80, 'x')).toStartWith(`${brand_text} `);
});

test('on a narrow terminal the model name gives up columns before the check does', async () => {
	const narrow = await row(
		40,
		'DeepSeek V4.1 Flash Ultra-fast',
		'pnpm test',
	);

	expect(narrow).toStartWith(`${brand_text} · check pnpm test`);
	expect(narrow).toContain('…');
	expect(narrow.length).toBeLessThanOrEqual(40);
});
