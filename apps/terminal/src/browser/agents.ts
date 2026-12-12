import { page_commands } from '@svarness/app/commands/page-commands';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { command_marker, Conversation } from '@svarness/core';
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

async function stream_command(page: Page) {
	chat.phase = 'replying';
	chat.run_started_at = Date.now();
	chat.messages.push({
		role: 'assistant',
		text: command_marker(0),
		commands: [
			{
				command: 'build',
				cwd: '.',
				status: 'running',
				output: 'first',
			},
		],
	});

	const live = page.getByText('Output (live)');
	const output = page.getByText('second', { exact: true });

	const command = page.getByRole('button', {
		name: /▸ Running \$ build/,
	});

	await command.waitFor();
	assert.match(
		await page.locator('.frame-title').innerText(),
		/^Working… \d+s$/,
	);
	assert.equal(
		await page.getByText('first', { exact: true }).count(),
		0,
	);
	const row = await command.elementHandle();
	await command.click();
	await live.waitFor();
	await page.keyboard.press('Control+o');
	await command.waitFor();
	await page.keyboard.press('Control+o');
	await live.waitFor();

	const reply = chat.messages[0];
	const run = reply.commands![0];
	run.output = 'second';
	await output.waitFor();
	assert.equal(await live.count(), 1);

	run.status = 'done';
	run.exit_code = 0;
	chat.phase = 'idle';
	chat.run_started_at = undefined;
	await page.getByText('Output (1 line)').waitFor();
	assert.ok(await row.evaluate((el) => el.isConnected));
	assert.match(await row.innerText(), /▾ Ran \$ build exit 0/);
	assert.equal(await output.count(), 1);

	// Only the reply key should distinguish the writer's transcript.
	browser_team[1].conversation.messages.push({
		...reply,
		commands: [{ ...run }],
	});

	// The writer's copy starts closed, independently of the parent's.
	return async () => {
		const closed = page.getByRole('button', {
			name: /▸ Ran \$ build/,
		});

		await closed.waitFor();
		assert.equal(await output.count(), 0);
		await closed.click();
		await output.waitFor();
	};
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

	const check_writer_output = await stream_command(page);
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

	await check_writer_output();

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
	assert.equal(session, 'parent');
} finally {
	twin.stop();
	chat.dispose();

	for (const agent of browser_team) agent.conversation.dispose();
}
