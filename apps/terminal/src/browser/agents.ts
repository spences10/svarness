import { page_commands } from '@svarness/app/commands/page-commands';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { ended_agent } from '@svarness/view';
import { start_web } from '@svarness/web';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';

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

// Keep both transcripts identical so only the reply key distinguishes them.
async function stream_command(page: Page) {
	const text = '::command(index=0)';
	chat.messages.push({
		role: 'assistant',
		text,
		commands: [
			{
				command: 'build',
				cwd: '.',
				status: 'running',
				output: 'first',
			},
		],
	});
	await page.getByText('▸ Running $ build').click();
	await page.keyboard.press('Control+o');
	await page.getByText('▼ Output (live)').waitFor();
	const run = chat.messages[0].commands![0];
	run.output = 'second';
	await page.getByText('second', { exact: true }).waitFor();
	assert.equal(await page.getByText('▼ Output (live)').count(), 1);
	run.status = 'done';
	run.exit_code = 0;
	await page.getByText('▾ 1 command run').waitFor();
	await page.getByText('▼ Output (1 line)').waitFor();
	browser_team[1].conversation.messages.push({
		role: 'assistant',
		text,
		commands: [{ ...run }],
	});
}

async function check_agent_folds(page: Page) {
	await page.getByText('▸ 1 command run').waitFor();
	assert.equal(
		await page.getByText('second', { exact: true }).count(),
		0,
	);
	await page.getByText('▸ 1 command run').click();
	await page.getByText('▶ Output (1 line)').waitFor();
}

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

		await stream_command(page);
		await box.fill('main draft');
		await page.getByRole('button', { name: /2 idle/ }).click();
		await menu.waitFor();
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');
		const badge = page.locator('.agent-name');
		await badge.waitFor();
		assert.equal(await badge.textContent(), 'writer');
		await check_agent_folds(page);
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
