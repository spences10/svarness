import { Settings } from '@svarness/app/settings/settings.svelte';
import { newest_in_reply } from '@svarness/app/widgets/pins';
import {
	Conversation,
	type ChatModel,
	type WidgetSource,
} from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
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

async function mount(width: number, model: ChatModel = answer) {
	const chat = new Conversation({ model, sources: [note] });
	onTestFinished(() => chat.dispose());

	const ui = await testRender(App, {
		width,
		height: 30,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});

	onTestFinished(() => ui.dispose());
	await ui.waitForFrame((s) => s.includes('SVARNESS'));

	return { chat, ui };
}

async function two_pins(width: number) {
	const { chat, ui } = await mount(width);
	await chat.send('hello');
	chat.watch('note', { text: 'alpha' });
	chat.watch('note', { text: 'bravo' });

	const frame = await ui.waitForFrame(
		(s) =>
			s.includes('text=alpha') &&
			s.includes('text=bravo') &&
			s.includes('A reply to read.'),
	);

	const lines = frame.split('\n');

	const row = (text: string) =>
		lines.findIndex((line) => line.includes(text));

	return {
		chat,
		ui,
		lines,
		first: row('text=alpha'),
		second: row('text=bravo'),
		reply: row('A reply to read.'),
	};
}

test('at 110 columns pins stack to the right of the reply', async () => {
	const { lines, first, second, reply } = await two_pins(110);
	const x = lines[first].indexOf('text=alpha');
	expect(x).toBeGreaterThan(
		lines[reply].indexOf('A reply to read.') +
			'A reply to read.'.length,
	);
	expect(lines[second].indexOf('text=bravo')).toBe(x);
	expect(second).toBeGreaterThan(first);
});

test('below 110 columns pins sit between the reply and composer and fold after three', async () => {
	const { chat, ui, lines, first, second, reply } =
		await two_pins(109);

	expect(first).toBeGreaterThan(reply);
	expect(second).toBe(first + 1);
	expect(second).toBeLessThan(
		lines.findIndex((l) => l.includes('╭')),
	);

	for (const text of ['c', 'd', 'e']) chat.watch('note', { text });

	const folded = await ui.waitForFrame((s) =>
		s.includes('+2 more pinned'),
	);

	expect(folded).not.toContain('text=alpha');
	expect(folded).not.toContain('text=bravo');
});

test('/watch pins, /pin moves a reply widget, and /unwatch or Ctrl+X unpins', async () => {
	const { ui } = await mount(140, {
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
});

test.each([140, 84])(
	'clicking × stops only the selected pin at %i columns',
	async (width) => {
		const { ui, chat, lines, first } = await two_pins(width);
		const [alpha, bravo] = chat.widgets;
		await ui.mockMouse.click(lines[first].lastIndexOf('×'), first);

		const remaining = await ui.waitForFrame(
			(s) => !s.includes('alpha'),
		);

		expect(remaining).toContain('live · note text=bravo');
		expect(alpha.live).toBe(false);
		expect(chat.widgets).toEqual([bravo]);
	},
);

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
