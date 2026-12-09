// Chromium regression for a connected browser twin: F2 must not discard the
// draft or keep the old project policy until the user reloads the page.
import { Conversation } from '@svarness/core';
import { policy_files, policy_source } from '@svarness/local';
import { themes } from '@svarness/view';
import { start_web } from '@svarness/web';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { sample_image } from '../demo/images';
import { Settings } from '../settings.svelte';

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

const dir = await mkdtemp(join(tmpdir(), 'browser-approvals-'));

const policy_paths = policy_files(dir, {
	XDG_CONFIG_HOME: join(dir, 'config'),
});

const settings = new Settings();

settings.policy = policy_source(policy_paths);

settings.propose_outside = async () => {
	throw new Error('Opening Approvals must not propose an edit.');
};

const chat = new Conversation({ model: { async reply() {} } });

const web = start_web({
	conversation: chat,
	settings,
	themes,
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
	await mkdir(dirname(policy_paths.user), { recursive: true });
	await writeFile(policy_paths.user, '{"review_outside":false}');
	await mkdir(dirname(policy_paths.project), { recursive: true });
	await writeFile(policy_paths.project, '{"review_outside":true}');
	const browser = await chromium.launch();

	try {
		const page = await browser.newPage({
			viewport: { width: 390, height: 844 },
		});

		await page.goto(web.url);
		const message = page.getByRole('textbox', { name: 'Message' });
		await message.fill('Draft for later');
		await paste_image(page);
		const draft = await message.inputValue();
		assert.match(draft, /Draft for later/);
		assert.match(draft, /\[Image #1\]/);
		await page.keyboard.press('F2');
		const outside = page.getByLabel('Outside writes in Auto');
		await page.getByText('Required by project policy.').waitFor();
		assert.equal(await outside.inputValue(), 'on');
		assert.ok(await outside.isDisabled());
		await page.keyboard.press('Escape');
		assert.equal(await message.inputValue(), draft);
		await rm(policy_paths.project);
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.keyboard.press('F2');
		await page
			.getByRole('heading', { name: 'Settings · Approvals' })
			.waitFor();
		await outside
			.locator('option:checked')
			.filter({ hasText: 'Apply without asking' })
			.waitFor({ state: 'attached' });
		assert.ok(await outside.isEnabled());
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
	web.stop();
	chat.dispose();
	await rm(dir, { recursive: true, force: true });
}
