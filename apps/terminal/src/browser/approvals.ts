// Chromium regression for a connected browser twin: F2 must not discard the
// draft, and an Approvals choice made in the page is saved at once.
import { sample_image } from '@svarness/app/demo/images';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { approval_field, approval_title } from '@svarness/view';
import { start_web } from '@svarness/web';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';

async function paste_image(page: Page) {
	await page
		.getByRole('textbox', { name: 'Message' })
		.evaluate((box, png) => {
			const clipboard = new DataTransfer();

			const bytes = Uint8Array.from(atob(png), (char) =>
				char.charCodeAt(0),
			);

			clipboard.items.add(
				new File([bytes], 'sample.png', { type: 'image/png' }),
			);
			box.dispatchEvent(
				new ClipboardEvent('paste', {
					clipboardData: clipboard,
					bubbles: true,
				}),
			);
		}, sample_image.data.toString('base64'));
	await page.getByRole('img', { name: 'sample.png' }).waitFor();
}

const settings = new Settings();

const chat = new Conversation({ model: { async reply() {} } });

const twin = await start_web({
	conversation: chat,
	settings,
	services: {
		usage() {
			throw new Error('No usage recorded.');
		},
		async read_file() {
			throw new Error('No workspace files.');
		},
	},
});

try {
	const browser = await chromium.launch();

	try {
		const page = await browser.newPage({
			viewport: { width: 390, height: 844 },
		});

		await page.goto(twin.url);
		const message = page.getByRole('textbox', { name: 'Message' });
		await message.fill('Draft for later');
		await paste_image(page);
		const draft = await message.inputValue();
		assert.match(draft, /Draft for later/);
		assert.match(draft, /\[Image #1\]/);
		await page.keyboard.press('F2');

		const branch = page.getByLabel(
			approval_field('branch_prompt')!.label,
		);

		await page
			.getByRole('heading', { name: approval_title })
			.waitFor();
		assert.equal(await branch.inputValue(), 'on');
		await page.keyboard.press('Escape');
		assert.equal(await message.inputValue(), draft);
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.keyboard.press('F2');
		const motion = page.getByLabel('Reduce motion');
		assert.equal(await motion.inputValue(), 'off');
		await motion.selectOption('on');
		await motion
			.locator('option:checked')
			.filter({ hasText: 'On' })
			.waitFor({ state: 'attached' });
		assert.equal(settings.reduce_motion, 'on');
		await branch.selectOption('off');
		await branch
			.locator('option:checked')
			.filter({ hasText: 'Keep the branch' })
			.waitFor({ state: 'attached' });
		assert.equal(settings.branch_prompt, 'off');
		await page.keyboard.press('Escape');
		await page.getByRole('img', { name: 'sample.png' }).waitFor();
		await message.press('Enter');
		await page
			.getByText(draft.trim(), { exact: true })
			.first()
			.waitFor();
		assert.equal(chat.messages[0]?.text, draft.trim());
		assert.equal(
			chat.messages[0]?.images?.[0]?.data,
			sample_image.data.toString('base64'),
		);
	} finally {
		await browser.close();
	}
} finally {
	twin.stop();
	chat.dispose();
}
