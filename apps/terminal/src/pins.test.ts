import { Settings } from '@svarness/app/settings/settings.svelte';
import {
	newest_in_reply,
	pin_layout,
} from '@svarness/app/widgets/pins';
import {
	Conversation,
	type ChatModel,
	type WidgetSource,
} from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';

const note: WidgetSource = {
	name: 'note',
	description: 'A test source.',
	args: {
		text: { type: 'string', required: true, description: 'Text.' },
	},
	start(args, emit) {
		emit({ text: args.text, status: 'ok' });
	},
};

const answer: ChatModel = {
	async reply({ on_event }) {
		on_event({ type: 'text', delta: 'A reply to read.' });
	},
};

async function mount(
	width: number,
	model: ChatModel = answer,
	height = 30,
) {
	const chat = new Conversation({ model, sources: [note] });

	const ui = await testRender(App, {
		width,
		height,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});

	await ui.waitForFrame((s) => s.includes('SVARNESS'));

	return { chat, ui };
}

// Column and row of the first match in the rendered frame.
function find(frame: string, needle: string) {
	const lines = frame.split('\n');
	const y = lines.findIndex((line) => line.includes(needle));

	return y < 0 ? undefined : { x: lines[y].indexOf(needle), y };
}

test('wide terminals use a right column, narrow ones a strip', () => {
	expect(pin_layout(140)).toBe('column');
	expect(pin_layout(110)).toBe('column');
	expect(pin_layout(84)).toBe('strip');
});

test('on a wide terminal pinned widgets stack in a column beside the reply', async () => {
	const { chat, ui } = await mount(140);
	await chat.send('hello');
	chat.watch('note', { text: 'alpha' });
	chat.watch('note', { text: 'bravo' });

	const frame = await ui.waitForFrame(
		(s) => s.includes('alpha') && s.includes('bravo'),
	);

	const reply = find(frame, 'A reply to read.')!;
	const first = find(frame, 'alpha')!;
	const second = find(frame, 'bravo')!;
	// The column is to the right of the reply text and stacks downward.
	expect(first.x).toBeGreaterThan(
		reply.x + 'A reply to read.'.length,
	);
	expect(second.x).toBe(first.x);
	expect(second.y).toBeGreaterThan(first.y);
	expect(frame).toContain('A reply to read.');
	chat.dispose();
	await ui.dispose();
});

test('on a narrow terminal pinned widgets are a strip above the composer, not over the reply', async () => {
	const { chat, ui } = await mount(84);
	await chat.send('hello');
	chat.watch('note', { text: 'alpha' });
	chat.watch('note', { text: 'bravo' });

	const frame = await ui.waitForFrame(
		(s) => s.includes('alpha') && s.includes('bravo'),
	);

	const lines = frame.split('\n');
	const reply = find(frame, 'A reply to read.')!;
	const first = find(frame, 'alpha')!;
	const second = find(frame, 'bravo')!;
	const composer = lines.findIndex((l) => l.includes('╭'));
	expect(first.y).toBeGreaterThan(reply.y);
	expect(second.y).toBe(first.y + 1);
	expect(second.y).toBeLessThan(composer);
	expect(lines[reply.y]).not.toContain('alpha');

	// Many pins fold into a count.
	for (const text of ['c', 'd', 'e']) chat.watch('note', { text });
	await ui.waitForFrame((s) => s.includes('+2 more pinned'));
	chat.dispose();
	await ui.dispose();
});

test('/watch pins, /pin moves a reply widget, and /unwatch or Ctrl+X unpins', async () => {
	const { chat, ui } = await mount(140, {
		async reply({ on_event, widgets }) {
			on_event({ type: 'text', delta: 'Look:' });
			await widgets!.watch('note', { text: 'inreply' });
			on_event({ type: 'text', delta: ' done.' });
		},
	});

	await ui.mockInput.typeText('hello');
	ui.mockInput.pressEnter();
	// A widget a reply started stays in the reply, not in the column.
	const shown = await ui.waitForFrame((s) => s.includes('inreply'));
	expect(shown).not.toContain('^X unpin');
	await ui.mockInput.typeText('/pin 1');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((s) => s.includes('Pinned widget 1.'));
	const moved = await ui.waitForFrame((s) => s.includes('^X unpin'));
	// Shown once, in the column, not also in the reply.
	expect(moved.split('live · note')).toHaveLength(2);
	// Ctrl+A must leave the pin alone; Ctrl+X removes only the newest.
	ui.mockInput.pressKey('a', { ctrl: true });
	await ui.mockInput.typeText('/watch note text=mine');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((s) => s.includes('live · note text=mine'));
	ui.mockInput.pressKey('x', { ctrl: true });

	const remaining = await ui.waitForFrame(
		(s) => !s.includes('live · note text=mine'),
	);

	expect(remaining).toContain('^X unpin');
	expect(remaining).toContain('live · note text=inreply');
	await ui.mockInput.typeText('/unwatch 1');
	ui.mockInput.pressEnter();

	const gone = await ui.waitForFrame((s) =>
		s.includes('Stopped widget 1.'),
	);

	// Unpinned, it is back in its reply, ended.
	expect(gone).toContain('ended · note');
	expect(gone).not.toContain('^X unpin');
	chat.dispose();
	await ui.dispose();
});

test('clicking × unpins a widget in the column and in the strip', async () => {
	for (const width of [140, 84]) {
		const { chat, ui } = await mount(width);
		const keep = chat.watch('note', { text: 'keepme' });
		const drop = chat.watch('note', { text: 'dropme' });

		const frame = await ui.waitForFrame(
			(s) => s.includes('keepme') && s.includes('dropme'),
		);

		const lines = frame.split('\n');
		// The × ends the widget's header row, which names its argument.
		const header = lines.findIndex((l) => l.includes('text=dropme'));
		const x = lines[header].lastIndexOf('×');
		await ui.mockMouse.click(x, header);
		await ui.waitForFrame((s) => !s.includes('dropme'));
		expect(chat.widgets.map((w) => w.id)).toEqual([keep.id]);
		expect(drop.live).toBe(false);
		chat.dispose();
		await ui.dispose();
	}
});

test('newest_in_reply picks the newest widget that is not pinned', () => {
	expect(
		newest_in_reply([
			{ id: 1, pinned: false },
			{ id: 2, pinned: false },
			{ id: 3, pinned: true },
		]),
	).toBe(2);
	expect(newest_in_reply([{ id: 1, pinned: true }])).toBe(0);
});
