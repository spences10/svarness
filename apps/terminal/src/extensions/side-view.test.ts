import { Conversation } from '@svarness/core';
import type {
	ExtensionView,
	ViewContext,
} from '@svarness/domain/harness-api';
import { expect, test, vi } from 'vite-plus/test';
import { render_app } from '../test/app.ts';
import { render_extension } from '../test/extensions.ts';
import { offline_extensions } from './index.ts';

test.each([140, 60])(
	'a side view shares the terminal with chat and keeps its place at %i columns',
	async (width) => {
		const extensions = offline_extensions();

		const chat = new Conversation({
			model: {
				async reply({ on_event }) {
					on_event({ type: 'text', delta: 'New reply' });
				},
			},
		});

		chat.restore([{ role: 'assistant', text: 'Previous reply' }]);
		const ui = await render_app(chat, { extensions, width });
		const keys = ui.mockInput;

		const frame = (text: string) =>
			ui.waitForFrame((s) => s.includes(text));

		let page = 1;
		let pane!: ViewContext;
		await keys.typeText('chat draft');
		await frame('chat draft');
		extensions.user.context(undefined, 'test').ui.side_view!({
			title: 'Side pane',
			mount(context) {
				pane = context;
			},
			on_key(key) {
				if (key.name !== 'tab' || key.kind !== 'press') return;
				page += key.shift ? -1 : 1;

				return true;
			},
			render: (ctx) => ({
				type: 'column',
				children: [
					{
						type: 'text',
						content: 'Page ' + page + ' at ' + ctx.width + ' columns',
					},
					{
						type: 'scroll',
						height: 3,
						children: Array.from({ length: 10 }, (_, i) => ({
							type: 'text',
							content: 'Item ' + i,
						})),
					},
				],
			}),
		});
		const opening = await frame('Page 1 at');
		expect(opening).toContain('Previous reply');
		expect(opening).toContain('chat draft');
		const rows = opening.split('\n');
		const start = rows.findIndex((s) => s.includes('Page 1 at'));

		if (width === 140)
			expect(rows[start].indexOf('Page 1 at')).toBeGreaterThan(
				width / 2,
			);
		else
			expect(start).toBeGreaterThan(
				rows.findIndex((s) => s.includes('Previous reply')),
			);

		keys.pressTab();
		expect(await frame('Page 2 at')).not.toContain('Item 3');
		keys.pressArrow('down');
		await frame('Item 3');
		keys.pressKey('s', { meta: true });
		keys.pressTab();
		await keys.typeText('!');
		expect(await frame('chat draft!')).toContain('Page 2 at');
		keys.pressEnter();
		expect(await frame('New reply')).toContain('Item 3');
		keys.pressKey('s', { meta: true });
		keys.pressTab({ shift: true });
		await frame('Page 1 at');

		const original = pane;
		const previous = pane.width;
		ui.resize(width === 140 ? 100 : 48, 20);
		await ui.waitForFrame(
			(s) =>
				pane.width !== previous &&
				s.includes('Page 1 at ' + pane.width),
		);
		expect(pane).toBe(original);
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('Page 1 at'));
		expect(pane.signal.aborted).toBe(true);
	},
);

test('replacing or cancelling a side view runs cleanup and aborts its context', async () => {
	const extensions = offline_extensions();
	const { frame, gone } = await render_extension(extensions, 80);
	const ui_context = extensions.user.context(undefined, 'test').ui;
	const cleanups = [vi.fn(), vi.fn(), vi.fn()];
	const signals: AbortSignal[] = [];

	const spec = (
		label: string,
		cleanup: () => void,
	): ExtensionView => ({
		title: label,
		mount(context: ViewContext) {
			signals.push(context.signal);

			return cleanup;
		},
		render: () => ({ type: 'text', content: label }),
	});

	ui_context.side_view!(spec('First pane', cleanups[0]));
	await frame('First pane');
	ui_context.side_view!(spec('Second pane', cleanups[1]));
	expect(await frame('Second pane')).not.toContain('First pane');
	expect(signals[0]?.aborted).toBe(true);
	expect(cleanups[0]).toHaveBeenCalledTimes(1);

	const cancel = new AbortController();
	ui_context.side_view!(
		spec('Cancelled pane', cleanups[2]),
		cancel.signal,
	);
	await frame('Cancelled pane');
	cancel.abort();
	await gone('Cancelled pane');
	expect(signals[1]?.aborted).toBe(true);
	expect(signals[2]?.aborted).toBe(true);
	expect(cleanups[1]).toHaveBeenCalledTimes(1);
	expect(cleanups[2]).toHaveBeenCalledTimes(1);
});
