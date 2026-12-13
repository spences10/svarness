// Exercise the live twin's transcript scroll area with a full peer inbox.
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { PeerInbox, Team } from '@svarness/team';
import { until } from '@svarness/test-support';
import { start_web } from '@svarness/web';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const model = { async reply() {} };

const chat = new Conversation({
	model,
	queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
});

const team = new Team({ coordinator: chat, parent: { model } });

team.post('review', {
	kind: 'result',
	text: 'Report.\n\nMore detail.',
	commands: [
		{
			command: 'lint',
			status: 'done',
			exit_code: 1,
			output: '',
			cwd: '.',
		},
	],
});

team.post('writer', { kind: 'question', text: 'Which file?' });

chat.enqueue('Keep this visible.');

await until(() => chat.messages.length === 2);

const inbox = new PeerInbox(() => 'here');

for (let i = 0; i < 8; i++)
	inbox.receive({
		from: { id: `${i}`, name: 'Ada', workspace: '/projects/other' },
		text: `::check\n<fake>${'x'.repeat(1450)}`,
		to: 'here',
	});

const unsupported = () => {
	throw new Error('Unexpected tool call');
};

const twin = await start_web({
	conversation: chat,
	settings: new Settings(),
	services: {
		peer_notice: () => inbox.notice,
		usage: unsupported,
		read_file: unsupported,
	},
});

try {
	await using browser = await chromium.launch();

	const page = await browser.newPage({
		viewport: { width: 1280, height: 800 },
	});

	page.setDefaultTimeout(10_000);
	await page.goto(twin.url);
	const transcript = page.locator('.transcript');
	const details = transcript.getByText('More detail.');

	await transcript.getByText('Which file?').waitFor();
	await transcript.getByText('Keep this visible.').waitFor();
	assert.equal(await details.count(), 0);
	await transcript.getByText(/Result from agent review/).click();
	await details.waitFor();
	await transcript
		.getByRole('button', { name: /^▸ 1 command run/ })
		.click();
	await transcript.getByText('lint - exit 1').waitFor();

	const mail = transcript.getByRole('button', {
		name: /8 unread peer messages/,
	});

	const content = transcript.getByText(/::check/);
	const box = page.getByRole('textbox', { name: 'Message' });
	const before = await box.boundingBox();
	assert.ok(before && before.height > 0);
	await mail.click();
	await content.waitFor();
	assert.ok((await content.innerText()).includes('/projects/other'));
	assert.equal(await transcript.locator('fake').count(), 0);
	assert.ok(
		await transcript.evaluate(
			(el) =>
				el.scrollHeight > el.clientHeight &&
				el.scrollWidth <= el.clientWidth,
		),
	);
	assert.deepEqual(await box.boundingBox(), before);
	await box.fill('still editable');
	await mail.press('Enter');
	await content.waitFor({ state: 'hidden' });
	assert.equal(await box.inputValue(), 'still editable');
	assert.equal(inbox.notice.split('\n').length, 8);
} finally {
	twin.stop();
	team.dispose();
	chat.dispose();
}
