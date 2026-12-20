import { Conversation } from '@svarness/core';
import type { ViewContext } from '@svarness/domain/harness-api';
import { expect, test, vi } from 'vite-plus/test';
import { render_app } from '../test/app.ts';
import {
	documented_extension,
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import { offline_extensions, start_extensions } from './index.ts';

test.each([38, 108])(
	'a standalone view accepts Enter and clicks at %i columns and restores the draft',
	async (width) => {
		const live = extension_workspace();

		const runtime = start_extensions({
			...live,
			extension_files: [documented_extension(live.cwd, 'tally.ts')],
		});

		await runtime.user.ready;

		const { keys, mouse, frame, gone } = await render_extension(
			runtime,
			width,
		);

		await keys.typeText('private draft');
		await frame('private draft');
		const done = runtime.user.run('tally', '');
		expect(await frame('Count: 0')).not.toContain('private draft');
		keys.pressEnter();
		const rows = (await frame('Count: 1')).split('\n');
		const y = rows.findIndex((line) => line.includes('Add'));
		await mouse.click(rows[y].indexOf('Add'), y);
		await frame('Count: 2');
		keys.pressEscape();
		await done;
		await gone('Tally');
		await keys.typeText('!');
		await frame('private draft!');
	},
);

test('a live view keeps focus and the edit position across refresh, reorder and resize', async () => {
	const extensions = offline_extensions();

	const ui = await render_app(
		new Conversation({ model: { async reply() {} } }),
		{ extensions, width: 96 },
	);

	const keys = ui.mockInput;

	const frame = (text: string) =>
		ui.waitForFrame((s) => s.includes(text));

	const { view } = extensions.user.context(undefined, 'test').ui;
	let context!: ViewContext;
	let reversed = false;
	let submitted = '';
	const cleanup = vi.fn();

	const done = view!({
		title: 'Editor',
		mount(ctx) {
			context = ctx;
			ctx.focus('name');

			return cleanup;
		},
		on_key(key, ctx) {
			if (key.name === 'f2' && key.kind === 'press') {
				ctx.focus('finish');

				return true;
			}
		},
		render(ctx) {
			const fields = [
				{
					type: 'button',
					id: 'finish',
					label: 'Finish',
					on_press: ctx.close,
				},
				{
					type: 'input',
					id: 'name',
					placeholder: 'Type here',
					on_submit: async (value: string) => {
						await Promise.resolve();
						submitted = value;
					},
				},
			] as const;

			return {
				type: 'column',
				children: [
					{
						type: 'markdown',
						content: `*Area* ${ctx.width}x${ctx.height}`,
					},
					{ type: 'divider' },
					{
						type: 'box',
						border: true,
						children: [
							{
								type: 'code',
								language: 'ts',
								content: `const result = '${submitted}';`,
							},
						],
					},
					{
						type: 'row',
						children: (reversed ? fields.toReversed() : fields).map(
							(field) => ({ ...field, width: '50%' }),
						),
					},
				],
			};
		},
	});

	await frame('Area 94x22');
	await keys.typeText('ac');
	keys.pressArrow('left');
	reversed = true;
	context.refresh();
	ui.resize(40, 18);
	await frame('Area 38x16');
	await keys.typeText('b');
	keys.pressEnter();
	await frame("result = 'abc'");
	keys.pressKey('F2');
	await frame('› Finish');
	keys.pressEnter();
	await done;
	expect(context.signal.aborted).toBe(true);
	expect(cleanup).toHaveBeenCalledTimes(1);
});

test('scroll position survives refresh, Tab moves to the next control, unloading cancels queued views', async () => {
	const runtime = offline_extensions();
	const { frame, keys, gone } = await render_extension(runtime, 50);
	const { view } = runtime.user.context(undefined, 'test').ui;
	let context!: ViewContext;
	const cleanup = vi.fn();
	let title = 'First';

	const done = view!({
		title: 'Browser',
		mount(ctx) {
			context = ctx;

			return cleanup;
		},
		render: () => ({
			type: 'column',
			children: [
				{ type: 'text', content: title },
				{
					type: 'scroll',
					height: 4,
					id: 'results',
					children: Array.from({ length: 20 }, (_, i) => ({
						type: 'text',
						content: `line ${i}`,
					})),
				},
				{ type: 'button', label: 'Next', on_press: vi.fn() },
			],
		}),
	});

	const mount = vi.fn();

	const pending = view!({
		title: 'Waiting',
		mount,
		render: () => ({ type: 'text', content: 'Queued' }),
	});

	expect(await frame('line 0')).not.toContain('line 4');
	keys.pressArrow('down');
	await frame('line 4');
	title = 'Updated';
	context.refresh();
	expect(await frame(title)).toContain('line 4');
	keys.pressTab();
	await frame('› Next');
	runtime.user.found.dispose();
	await Promise.all([pending, done]);
	await gone('Browser');
	expect(cleanup).toHaveBeenCalledTimes(1);
	expect(context.signal.aborted).toBe(true);
	expect(mount).not.toHaveBeenCalled();
});

test('Tab reveals offscreen controls and a failed action leaves Esc and the next prompt usable', async () => {
	const runtime = offline_extensions();
	const { frame, keys } = await render_extension(runtime, 60);
	const ui = runtime.user.context(undefined, 'test').ui;

	const done = ui.view!({
		title: 'Actions',
		render: () => ({
			type: 'scroll',
			height: 3,
			children: [
				{ type: 'text', content: 'one\ntwo\nthree\nfour' },
				{
					type: 'button',
					label: 'Run',
					async on_press() {
						throw new Error('Action failed');
					},
				},
			],
		}),
	});

	const next = ui.panel({ kind: 'busy', title: 'Next prompt' });
	expect(await frame('one')).not.toContain('Run');
	keys.pressTab();
	await frame('› Run');
	keys.pressEnter();
	await frame('Action failed');
	keys.pressEscape();
	await done;
	await frame('Next prompt');
	keys.pressEscape();
	await next;
});

test('a controlled field can clear after submit without reporting a second edit', async () => {
	const runtime = offline_extensions();
	const { frame, keys } = await render_extension(runtime, 48);
	const ui = runtime.user.context(undefined, 'test').ui;
	const edits: string[] = [];
	let value = '';
	let submitted = '';

	const done = ui.view!({
		title: 'Entry',
		render: () => ({
			type: 'column',
			children: [
				{ type: 'text', content: 'Saved: ' + submitted },
				{
					type: 'input',
					value,
					placeholder: 'New value',
					on_input(text) {
						edits.push(text);
						value = text;
					},
					on_submit(text) {
						submitted = text;
						value = '';
					},
				},
			],
		}),
	});

	await frame('New value');
	await keys.typeText('x');
	await frame('x');
	keys.pressEnter();
	expect(await frame('Saved: x')).toContain('New value');
	expect(edits).toEqual(['x']);
	keys.pressEscape();
	await done;
});
