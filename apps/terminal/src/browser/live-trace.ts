import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { twin_launcher } from '../twin.ts';

// Keep /events busier than the trace refresh interval until the test ends.
const finish_reply = Promise.withResolvers<void>();

const { chat, session, stores, close } = open_test_session({
	async reply({ on_event }) {
		const stream = setInterval(
			() => on_event({ type: 'text', delta: '.' }),
			60,
		);

		try {
			await finish_reply.promise;
		} finally {
			clearInterval(stream);
		}
	},
});

const { services } = session;
const settings = new Settings();
const launch = twin_launcher({ settings, run: { settings } });

const twin = await launch(chat, services);

const turn = chat.send('Start a long reply');

try {
	await using browser = await chromium.launch();

	const page = await browser.newPage({
		viewport: { width: 1280, height: 800 },
	});

	// The first navigation builds the client from source. Keep the short
	// interaction deadline for the live updates, not the Vite build.
	await page.goto(twin.url);
	page.setDefaultTimeout(5000);
	const box = page.getByRole('textbox', { name: 'Message' });
	await box.fill('/name First draft');
	await box.press('Enter');
	await page.getByText('First draft', { exact: true }).waitFor();
	assert.equal(chat.phase, 'replying');
	assert.equal(chat.queue.items.length, 0);

	await box.fill('/observability trace');
	await box.press('Enter');
	const trace = page.locator('.trace-page');
	await trace
		.getByText(/Nothing is recorded for this session/)
		.waitFor();

	const where = {
		workspace: services.workspace,
		session_id: services.current_session(),
	};

	const call = { call_id: '1', name: 'read' };
	const started_at = Date.now();
	stores.observability.record(where, 0, {
		type: 'tool_start',
		...call,
	});
	const running = trace.locator('.trace-span .trace-bar.open');
	await running.waitFor();
	assert.equal(chat.phase, 'replying');
	await page.keyboard.press('p');
	await trace.getByText(/Paused:/).waitFor();
	stores.observability.record(where, 0, {
		type: 'tool_end',
		...call,
		started_at,
		ended_at: Date.now(),
		is_error: false,
		result_bytes: 2,
	});
	await page.keyboard.press('p');
	await running.waitFor({ state: 'hidden' });
	const read = trace.getByText('read', { exact: true });
	await read.waitFor();
	await trace.locator('summary').click();
	await read.waitFor({ state: 'hidden' });
	await trace.getByRole('button', { name: /Expand all/ }).click();
	await read.waitFor();
	const search = trace.getByRole('searchbox');
	await search.fill('pf');
	await trace.getByText('No matching spans.').waitFor();
	await search.fill('READ');
	await read.waitFor();
	const type = trace.getByRole('combobox', { name: 'Type' });
	await type.selectOption('request');
	await read.waitFor({ state: 'hidden' });
	await type.selectOption('tool');
	await read.waitFor();
	await trace
		.getByRole('combobox', { name: 'Sort' })
		.selectOption('duration');
	await read.click();
	await trace.locator('.trace-detail').waitFor();
	await inspect_tabs(page);
	assert.equal(chat.phase, 'replying');
	finish_reply.resolve();
	await turn;
	services.flush_session?.();
	assert.equal(services.session_title()?.title, 'First draft');
} finally {
	finish_reply.resolve();
	await turn;
	twin.stop();
	close();
}

async function inspect_tabs(page: Page) {
	const trace = page.locator('.trace-page');
	const sheet = page.getByRole('dialog');
	await sheet.getByText('tool call').waitFor();
	await page.keyboard.press('Escape');
	await sheet.waitFor({ state: 'hidden' });

	const tab = (name: string) =>
		trace.getByRole('tab', { name: new RegExp(`^${name}`) });

	await tab('Turns').click();
	await trace.getByRole('table', { name: 'turns' }).waitFor();
	await page.keyboard.press('ArrowRight');
	const tools = trace.getByRole('table', { name: 'tool calls' });
	await tools.getByRole('link', { name: 'read' }).click();
	await sheet.getByText('tool call').waitFor();
	assert.match(page.url(), /tab=tools&span=/);
	await sheet.getByRole('button', { name: /Close/ }).click();
	await tab('Events').click();
	const events = trace.getByRole('table', { name: 'events' });
	await events.getByText('tool_end').waitFor();
	await trace
		.getByRole('combobox', { name: 'event types' })
		.selectOption('tool_start');
	assert.equal(await events.getByText('tool_end').count(), 0);
	await events.getByText('tool_start').waitFor();
	const started_at = Date.now() - 100;
	stores.observability.record(
		{
			workspace: services.workspace,
			session_id: services.current_session(),
		},
		0,
		{
			type: 'request',
			provider: 'local',
			model: 'test-model',
			stop_reason: 'stop',
			started_at,
			ended_at: Date.now(),
			input_tokens: 100,
			output_tokens: 20,
			cache_read_tokens: 30,
			cache_write_tokens: 0,
			cost_usd: 0.05,
		},
	);
	await trace.getByText('$0.05').waitFor();
	await tab('Context').click();
	await trace.getByRole('link', { name: 'test-model' }).waitFor();
	await page.setViewportSize({ width: 1024, height: 768 });
	await page.reload();
	await trace
		.getByRole('table')
		.getByText('30', { exact: true })
		.waitFor();
	assert.ok(
		await trace.evaluate((el) => el.scrollWidth === el.clientWidth),
	);
}
