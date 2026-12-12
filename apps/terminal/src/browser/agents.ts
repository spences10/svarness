import {
	page_commands,
	run_page_command,
} from '@svarness/app/commands/page-commands';
import { revert_text } from '@svarness/app/revert-text';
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

const settings = new Settings();

const twin = await start_web({
	conversation: chat,
	settings,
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
		list: (viewing) => page_commands(chat, viewing),
		run: (text) => run_page_command(text, { chat, settings }),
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

async function stream_command(page: Page) {
	chat.messages.push({
		role: 'assistant',
		text: '::command(index=0)',
		commands: [
			{
				command: 'build',
				cwd: '.',
				status: 'running',
				output: 'first',
			},
		],
	});

	const live = page.getByText('▼ Output (live)');
	const output = page.getByText('second', { exact: true });
	await page.getByText('▸ Running $ build').click();
	await page.keyboard.press('Control+o');
	await live.waitFor();

	const reply = chat.messages[0];
	const run = reply.commands![0];
	run.output = 'second';
	await output.waitFor();
	assert.equal(await live.count(), 1);

	run.status = 'done';
	run.exit_code = 0;
	await page.getByText('▾ 1 command run').waitFor();
	await page.getByText('▼ Output (1 line)').waitFor();

	// Only the reply key should distinguish the writer's transcript.
	browser_team[1].conversation.messages.push({
		...reply,
		commands: [{ ...run }],
	});

	return output;
}

async function check_parent_undo(page: Page) {
	assert.equal(session, 'parent');
	const summary = { reverted: 1, stale: ['a.ts'], failed: ['b.ts'] };
	chat.undo = async () => summary;
	const box = page.getByRole('textbox', { name: 'Message' });
	await box.press('Control+z');
	await page.getByText(revert_text(summary)).waitFor();
}

try {
	await using browser = await chromium.launch();

	const page = await browser.newPage({
		viewport: { width: 1280, height: 800 },
	});

	page.setDefaultTimeout(10_000);
	await page.goto(twin.url);
	const box = page.getByRole('textbox', { name: 'Message' });
	const menu = page.getByRole('dialog', { name: 'Agents' });
	const badge = page.locator('.agent-name');
	const focus = page.locator(':focus');

	async function submit(text: string) {
		await box.fill(text);
		await box.press('Enter');
	}

	async function dismiss_menu() {
		await page.keyboard.press('Escape');
		await menu.waitFor({ state: 'hidden' });
	}

	const wait_for_draft = (text: string) =>
		page.waitForFunction(
			(value) => document.querySelector('textarea')?.value === value,
			text,
		);

	await submit('/agents');
	await menu.waitFor();
	const bounds = await menu.boundingBox();
	assert.ok(bounds);
	assert.ok(Math.abs(bounds.x + bounds.width / 2 - 640) <= 1);
	assert.ok(Math.abs(bounds.y + bounds.height / 2 - 400) <= 1);
	await dismiss_menu();
	await box.press('ArrowDown');
	assert.equal(await menu.count(), 0);

	const output = await stream_command(page);
	await box.fill('main draft');
	await page.getByRole('button', { name: /2 idle/ }).click();
	await menu.waitFor();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await badge.waitFor();
	assert.equal(await badge.textContent(), 'writer');
	assert.notEqual(
		await badge.evaluate(
			(el) => getComputedStyle(el).backgroundColor,
		),
		'rgba(0, 0, 0, 0)',
	);

	const summary = page.getByText('▸ 1 command run');
	await summary.waitFor();
	assert.equal(await output.count(), 0);
	await summary.click();
	await page.getByText('▶ Output (1 line)').waitFor();

	assert.equal(await box.inputValue(), '');
	await submit('agent reply');
	await wait_for_draft('');
	assert.deepEqual(sent, ['writer: agent reply']);
	await box.fill('agent draft');
	await box.press('Escape');
	await menu.waitFor();
	assert.match(await focus.innerText(), /writer/);
	await dismiss_menu();
	await wait_for_draft('main draft');
	assert.equal(await badge.count(), 0);

	await submit('/agents writer');
	await badge.waitFor();
	assert.equal(await box.inputValue(), 'agent draft');
	await box.press('Escape');
	await menu.waitFor();
	await dismiss_menu();
	await wait_for_draft('');

	await submit('/agents archivist');
	await badge.waitFor();
	assert.equal(await badge.textContent(), archived.name);
	await submit('/agents');
	await menu.waitFor();
	assert.equal(await focus.innerText(), 'Back to parent session');
	await dismiss_menu();
	assert.equal(await badge.textContent(), archived.name);
	await submit('/agents');
	await menu.waitFor();
	await page.keyboard.press('Enter');
	await badge.waitFor({ state: 'hidden' });
	await check_parent_undo(page);
} finally {
	twin.stop();
	chat.dispose();

	for (const agent of browser_team) agent.conversation.dispose();
}
