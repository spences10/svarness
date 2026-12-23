import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { render_app } from '../test/app.ts';
import { live_extension_session } from '../test/extensions.ts';
import { click_on } from './test-transcript.ts';

const changes = Array.from({ length: 7 }, (_, i) => ({
	path: `file-${i + 1}.ts`,
	before: `old ${i + 1}\n`,
	after: `new ${i + 1}\n`,
	status: 'applied' as const,
}));

test.each([60, 140])(
	'review a reply without installed extensions at %i columns',
	async (width) => {
		const chat = new Conversation({
			model: {
				async reply({ on_event }) {
					on_event({ type: 'text', delta: 'Later reply' });
				},
			},
		});

		chat.restore([
			{ role: 'assistant', text: 'Edited seven files', changes },
		]);
		const ui = await render_app(chat, { width, height: 32 });
		const keys = ui.mockInput;

		const frame = (text: string) =>
			ui.waitForFrame((s) => s.includes(text));

		await keys.typeText('draft');
		await click_on(ui, await frame('Review diff'), 'Review diff');
		const first = await frame('1 of 7 • file-1.ts');
		expect(first).toContain('Reply snapshot');
		expect(first).toContain('- old 1');
		expect(first).toContain('+ new 1');
		keys.pressTab();
		await frame('2 of 7 • file-2.ts');
		keys.pressKey('s', { meta: true });
		await keys.typeText('!');
		expect(await frame('draft!')).toContain('2 of 7');
		keys.pressEnter();
		expect(await frame('Later reply')).toContain('+ new 2');
		keys.pressKey('s', { meta: true });
		keys.pressTab({ shift: true });
		await frame('1 of 7 • file-1.ts');
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Reply snapshot'));
	},
);

test('the built-in tool opens the latest matching snapshot, not the working tree', async () => {
	const { slot, chat, services, extensions } =
		await live_extension_session();

	chat.restore([
		{ role: 'assistant', text: 'First', changes },
		{ role: 'assistant', text: 'Latest', changes: [changes[0]] },
	]);

	const ui = await render_app(chat, {
		extensions,
		services,
		width: 125,
	});

	const tool = slot.found.tools.find(
		(t) => t.name === 'open_diff_review',
	)!;

	const signal = new AbortController().signal;
	expect(
		(await tool.run({ path: 'missing.ts' }, signal)).is_error,
	).toBe(true);
	expect(
		(await tool.run({ path: 'file-4.ts' }, signal)).is_error,
	).not.toBe(true);
	await ui.waitForFrame((s) => s.includes('4 of 7 • file-4.ts'));
});

test('quoted patches are labelled separately from recorded edits', async () => {
	const chat = new Conversation({ model: { async reply() {} } });
	chat.restore([
		{
			role: 'assistant',
			text: [
				'```diff',
				'--- a/one',
				'+++ b/one',
				'@@ -1 +1 @@',
				'-old',
				'+changed',
				'--- /dev/null',
				'+++ b/two',
				'@@ -0,0 +1 @@',
				'+created',
				'```',
			].join('\n'),
		},
	]);
	const ui = await render_app(chat, { width: 125, height: 32 });
	await click_on(
		ui,
		await ui.waitForFrame((s) => s.includes('Review diff')),
		'Review diff',
	);

	const first = await ui.waitForFrame((s) =>
		s.includes('1 of 2 • one'),
	);

	expect(first).toContain('Reply text • patch');
	ui.mockInput.pressTab();
	expect(
		await ui.waitForFrame((s) => s.includes('2 of 2 • two')),
	).toContain('+ created');
});
