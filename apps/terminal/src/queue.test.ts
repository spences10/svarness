import { Conversation, type ChatModel } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { until } from '@svarness/test-support';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { commands_now } from './commands.ts';
import type { AppServices } from './services.ts';
import { retry_frame_waits } from './test-frames.ts';
import { setTimeout as sleep } from 'node:timers/promises';

// A model whose replies wait for release(). `step` runs the next tool step
// of the current reply: it asks for steering and records what it got.
function held() {
	const sent: string[] = [];
	const steered: string[] = [];
	let release: () => void = () => {};
	let step: () => void = () => {};

	const model: ChatModel = {
		reply(input) {
			sent.push(input.messages.at(-1)!.text);
			input.on_event({ type: 'text', delta: `Reply ${sent.length}` });

			step = () => {
				for (const m of input.steer?.() ?? []) steered.push(m.text);
				input.on_event({ type: 'text', delta: 'after the step' });
			};

			return new Promise<void>((resolve, reject) => {
				release = resolve;
				input.signal.addEventListener('abort', () =>
					reject(input.signal.reason),
				);
			});
		},
	};

	return {
		model,
		sent,
		steered,
		release: () => release(),
		step: () => step(),
	};
}

async function mount(chat: Conversation, services?: AppServices) {
	const ui = await testRender(App, {
		width: 96,
		height: 24,
		kittyKeyboard: true,
		props: { conversation: chat, mode: 'Offline fixture', services },
	});

	return retry_frame_waits(ui);
}

test('Enter while replying queues in order; ↑ edits the newest, × removes one', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('first');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));
		await keys.typeText('second');
		keys.pressEnter();
		await keys.typeText('third');
		keys.pressEnter();
		await keys.typeText('fourth');
		keys.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('after the reply · second') &&
				s.includes('after the reply · fourth') &&
				s.includes('Enter queue'),
		);

		// ↑ on the empty composer takes the newest back to edit.
		keys.pressArrow('up');
		await ui.waitForFrame(
			(s) => !s.includes('after the reply · fourth'),
		);
		await keys.typeText(' edited');
		keys.pressEnter();

		// × removes the third.
		const frame = await ui.waitForFrame((s) =>
			s.includes('after the reply · fourth edited'),
		);

		const rows = frame.split('\n');
		const row = rows.findIndex((r) => r.includes('· third'));
		await ui.mockMouse.click(rows[row].indexOf('×'), row);
		await ui.waitForFrame((s) => !s.includes('· third'));

		fake.release();
		await until(() => fake.sent.length === 2);
		fake.release();
		await until(() => fake.sent.length === 3);
		fake.release();
		await until(
			() => chat.phase === 'idle' && !chat.queue.items.length,
		);
		expect(fake.sent).toEqual(['first', 'second', 'fourth edited']);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('Ctrl+Enter steers into the turn at its next tool step, or waits for the next turn', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('look');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));
		await keys.typeText('check tests too');
		keys.pressEnter({ ctrl: true });
		await ui.waitForFrame((s) =>
			s.includes('next tool step · check tests too'),
		);
		fake.step();
		await ui.waitForFrame(
			(s) =>
				s.includes('after the step') &&
				!s.includes('next tool step ·'),
		);
		expect(fake.steered).toEqual(['check tests too']);
		expect(chat.messages.map((m) => m.role)).toEqual([
			'user',
			'assistant',
			'user',
			'assistant',
		]);

		// No tool step follows: the steering message waits for the next turn.
		await keys.typeText('late');
		keys.pressEnter({ ctrl: true });
		await ui.waitForFrame((s) => s.includes('next tool step · late'));
		fake.release();
		await until(() => fake.sent.length === 2);
		expect(fake.sent).toEqual(['look', 'late']);
		fake.release();
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('Alt+Enter still steers, for terminals without the kitty protocol', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('look');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));
		await keys.typeText('and this');
		keys.pressEnter({ meta: true });
		await ui.waitForFrame((s) =>
			s.includes('next tool step · and this'),
		);
		fake.step();
		await until(() => fake.steered.length === 1);
		expect(fake.steered).toEqual(['and this']);
		fake.release();
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('a queued item clicked to edit goes back to its place when queued again', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('first');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));

		for (const text of ['second', 'third', 'fourth']) {
			await keys.typeText(text);
			keys.pressEnter();
		}

		const frame = await ui.waitForFrame((s) =>
			s.includes('after the reply · fourth'),
		);

		const rows = frame.split('\n');
		const row = rows.findIndex((r) => r.includes('· third'));
		await ui.mockMouse.click(rows[row].indexOf('third'), row);
		await ui.waitForFrame((s) => !s.includes('reply · third'));
		await keys.typeText(' edited');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('· third edited'));
		expect(chat.queue.items.map((i) => i.text)).toEqual([
			'second',
			'third edited',
			'fourth',
		]);

		// Up takes the newest; it goes back to the end.
		keys.pressArrow('up');
		await ui.waitForFrame((s) => !s.includes('reply · fourth'));
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('reply · fourth'));
		expect(chat.queue.items.map((i) => i.text)).toEqual([
			'second',
			'third edited',
			'fourth',
		]);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('a queued command whose panel opens holds the rest of the queue until the panel closes', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('first');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));
		await keys.typeText('/rewind');
		await ui.waitForFrame((s) => s.includes('after the reply'));
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('after the reply · /rewind'),
		);
		await keys.typeText('next');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('after the reply · next'),
		);

		fake.release();
		await ui.waitForFrame((s) =>
			s.includes('Rewind conversation + files'),
		);
		await sleep(50);
		expect(fake.sent).toEqual(['first']);
		expect(chat.queue.items.map((i) => i.text)).toEqual(['next']);

		keys.pressEscape();
		await until(() => fake.sent.length === 2);
		expect(fake.sent).toEqual(['first', 'next']);
		fake.release();
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('Esc stops the reply and the queue goes out', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('long');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));
		await keys.typeText('next');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('after the reply · next'),
		);
		keys.pressEscape();
		await ui.waitForFrame(
			(s) => s.includes('Stopped.') && s.includes('Reply 2'),
		);
		expect(fake.sent).toEqual(['long', 'next']);
		fake.release();
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('mid-turn, safe commands run at once and conversation commands wait in the queue', async () => {
	const fake = held();
	const chat = new Conversation({ model: fake.model });
	let fresh = 0;

	const ui = await mount(chat, {
		list_sessions: () => [],
		resume_session() {},
		new_session() {
			if (chat.phase !== 'idle') throw new Error('busy');
			fresh++;
		},
		current_session: () => 'current',
		session_title: () => undefined,
		rename_session: (title) => title,
		branch_session: () => ({ draft: '', images: [] }),
		list_files: async () => ({ entries: [], omitted: false }),
		run_code: async () => '',
		read_file: async () => '',
		web: async () => 'http://127.0.0.1:1/?token=test',
		open_url: async () => false,
		copy_text: async () => true,
		usage: () => {
			throw new Error('unused');
		},
	});

	const keys = ui.mockInput;

	try {
		await keys.typeText('work');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Reply 1'));

		// The picker opens mid-turn and marks what waits.
		await keys.typeText('/ne');
		await ui.waitForFrame((s) =>
			s.includes(
				'/new · Start a fresh workspace session · after the reply',
			),
		);
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('after the reply · /new'),
		);
		expect(fresh).toBe(0);

		await keys.typeText('/widgets');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('No live widgets.'));

		fake.release();
		await until(() => fresh === 1);
		await ui.waitForFrame((s) =>
			s.includes('Started a new workspace session.'),
		);
		expect(chat.queue.items).toEqual([]);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

// A model that pauses at its round limit, then writes what was answered.
const pausing: ChatModel = {
	async reply(input) {
		input.on_event({ type: 'text', delta: 'Reading' });
		const go = await input.on_round_limit!();
		input.signal.throwIfAborted();
		input.on_event({ type: 'text', delta: go ? ' · went on' : '' });
	},
};

test('at the tool round limit Enter continues the turn and Esc stops it', async () => {
	const chat = new Conversation({ model: pausing, rounds: () => 3 });
	const ui = await mount(chat);
	const keys = ui.mockInput;

	try {
		await keys.typeText('dig');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('Continue for another 3 rounds?'),
		);
		keys.pressEnter();
		await ui.waitForFrame(
			(s) => s.includes('went on') && chat.phase === 'idle',
		);

		await keys.typeText('again');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('Continue for another 3 rounds?'),
		);
		keys.pressEscape();
		await ui.waitForFrame(
			(s) => s.includes('Stopped.') && chat.phase === 'idle',
		);
		expect(chat.messages.at(-1)?.text).toBe('Reading\n\n_Stopped._');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('commands that change the conversation are flagged and marked while a turn runs', () => {
	const flagged = commands_now(true)
		.filter((c) => c.changes)
		.map((c) => c.id);

	expect(flagged).toEqual([
		'history',
		'resume',
		'new',
		'name',
		'reload',
		'undo',
		'rewind',
		'compact',
		'login',
		'logout',
	]);

	for (const c of commands_now(false))
		expect(c.description.endsWith('after the reply')).toBe(
			!!c.changes,
		);

	expect(
		commands_now(true).some((c) =>
			c.description.includes('after the reply'),
		),
	).toBe(false);
});
