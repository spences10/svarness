import { page_commands } from '@svarness/app/commands/page-commands';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { ended_agent, themes } from '@svarness/view';
import { start_web } from '@svarness/web';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// A real page and SSE connection, with no model requests or external services.
const model = { async reply() {} };
const chat = new Conversation({ model });

const browser_team = ['reviewer', 'writer'].map((name) => ({
	name,
	status: 'idle',
	finished: false,
	conversation: new Conversation({ model }),
}));

const sent: string[] = [];
let session = 'parent';
const archived = { ...ended_agent('archivist'), saved_id: 'saved' };

const unsupported = () => {
	throw new Error('Not part of this fixture');
};

const twin = await start_web({
	conversation: chat,
	settings: new Settings(),
	themes,
	services: {
		session_name: () =>
			session === 'saved' ? 'Task summary' : 'Coordinator',
		saved_agent_name: () =>
			session === 'saved' ? archived.name : undefined,
		agent_parent: () => (session === 'saved' ? 'parent' : undefined),
		ended_agents: () => (session === 'saved' ? [] : [archived]),
		resume_session(id) {
			session = id;
			chat.restore([{ role: 'user', text: id }]);
		},
		usage: unsupported,
		read_file: unsupported,
	},
	commands: {
		list: () => page_commands(chat),
		run: unsupported,
		pick: unsupported,
	},
	extensions: [
		{
			id: 'agents',
			agents: () => ({
				listed: browser_team,
				agent: (name) => browser_team.find((a) => a.name === name),
				send: (name, text) => sent.push(`${name}: ${text}`),
				stop: unsupported,
				user_sent() {},
			}),
		},
	],
});

try {
	const browser = await chromium.launch();

	try {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 800 },
		});

		page.setDefaultTimeout(10000);
		await page.goto(twin.url);
		const box = page.getByRole('textbox', { name: 'Message' });
		const menu = page.getByRole('dialog', { name: 'Agents' });
		await box.fill('/agents');
		await box.press('Enter');
		await menu.waitFor();
		const bounds = await menu.boundingBox();
		assert.ok(bounds);
		assert.ok(Math.abs(bounds.x + bounds.width / 2 - 640) <= 1);
		assert.ok(Math.abs(bounds.y + bounds.height / 2 - 400) <= 1);
		await page.keyboard.press('Escape');
		await menu.waitFor({ state: 'hidden' });
		await box.press('ArrowDown');
		assert.equal(await menu.count(), 0);
		await box.fill('main draft');
		await page.getByRole('button', { name: /2 idle/ }).click();
		await menu.waitFor();
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');
		const badge = page.locator('.agent-name');
		await badge.waitFor();
		assert.equal(await badge.textContent(), 'writer');
		assert.notEqual(
			await badge.evaluate(
				(el) => getComputedStyle(el).backgroundColor,
			),
			'rgba(0, 0, 0, 0)',
		);
		assert.equal(await box.inputValue(), '');
		await box.fill('agent reply');
		await box.press('Enter');
		await page.waitForFunction(
			() => document.querySelector('textarea')?.value === '',
		);
		assert.deepEqual(sent, ['writer: agent reply']);
		await box.fill('agent draft');
		await box.press('Escape');
		await menu.waitFor();
		assert.match(await page.locator(':focus').innerText(), /writer/);
		await page.keyboard.press('Escape');
		await menu.waitFor({ state: 'hidden' });
		await page.waitForFunction(
			() =>
				document.querySelector('textarea')?.value === 'main draft',
		);
		assert.equal(await badge.count(), 0);
		await box.fill('/agents writer');
		await box.press('Enter');
		await badge.waitFor();
		assert.equal(await box.inputValue(), 'agent draft');
		await box.press('Escape');
		await menu.waitFor();
		await page.keyboard.press('Escape');
		await menu.waitFor({ state: 'hidden' });
		await page.waitForFunction(
			() => document.querySelector('textarea')?.value === '',
		);
		await box.fill('/agents archivist');
		await box.press('Enter');
		await badge.waitFor();
		assert.equal(await badge.textContent(), archived.name);
		await box.fill('/agents');
		await box.press('Enter');
		await menu.waitFor();
		assert.equal(
			await page.locator(':focus').innerText(),
			'Back to parent session',
		);
		await page.keyboard.press('Escape');
		await menu.waitFor({ state: 'hidden' });
		assert.equal(await badge.textContent(), archived.name);
		await box.fill('/agents');
		await box.press('Enter');
		await menu.waitFor();
		await page.keyboard.press('Enter');
		await badge.waitFor({ state: 'hidden' });
		assert.equal(session, 'parent');
	} finally {
		await browser.close();
	}
} finally {
	twin.stop();
	chat.dispose();

	for (const agent of browser_team) agent.conversation.dispose();
}
