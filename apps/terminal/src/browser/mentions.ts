import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { start_web } from '@svarness/web';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const chat = new Conversation({ model: { async reply() {} } });
const reads: string[] = [];
const requests: string[] = [];

const twin = await start_web({
	conversation: chat,
	settings: new Settings(),
	services: {
		usage() {
			throw new Error('No usage');
		},
		async list_files(dir) {
			requests.push(dir);

			return {
				entries:
					dir === '.'
						? ['my docs/hello.ts', 'src/hello.ts']
						: ['hello.ts'],
				omitted: false,
			};
		},
		async read_file(path) {
			reads.push(path);

			return 'const greeting = true;';
		},
	},
});

try {
	const browser = await chromium.launch();

	try {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 800 },
		});

		page.setDefaultTimeout(5000);
		await page.goto(twin.url);
		const box = page.getByRole('textbox', { name: 'Message' });
		await box.pressSequentially('see @hlo');
		await page.getByText(/› hello.ts.*src\//).waitFor();
		assert.deepEqual(requests, ['.']);
		assert.deepEqual(reads, []);
		await box.press('Control+g');
		await page.getByText('const greeting = true;').waitFor();
		await box.press('ArrowDown');
		await box.press('Enter');
		assert.equal(await box.inputValue(), 'see @"my docs/hello.ts" ');
		assert.deepEqual(reads, ['src/hello.ts']);
		await box.fill('@my');
		await page.getByText('› my docs/', { exact: true }).waitFor();
		await box.press('Enter');
		assert.equal(await box.inputValue(), '@"my docs/" ');
		await box.fill('@src');
		await page.getByText('› src/', { exact: true }).waitFor();
		await box.press('Tab');
		await page.getByText('› hello.ts', { exact: true }).waitFor();
		await box.press('Escape');
		assert.equal(await box.inputValue(), '@src/');
		await box.fill('@nothingmatches');
		await page.getByText('No matches', { exact: true }).waitFor();
		await box.press('Enter');
		assert.equal(await box.inputValue(), '@nothingmatches');
		assert.equal(chat.messages.length, 0);
	} finally {
		await browser.close();
	}
} finally {
	twin.stop();
	chat.dispose();
}
