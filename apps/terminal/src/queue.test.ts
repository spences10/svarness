import { commands_now } from '@svarness/app/commands/commands';
import type { AppServices } from '@svarness/app/services';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation, type ChatModel } from '@svarness/core';
import { until } from '@svarness/test-support';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

// Leave the first reply running. Each tool step takes steering messages;
// releasing the reply lets the app send the next queued message.
async function replying(
	options: { services?: AppServices; settings?: Settings } = {},
) {
	const sent: string[] = [];
	const steered: string[] = [];
	let release!: () => void;
	let step!: () => void;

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

	const chat = new Conversation({ model });

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 96,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline fixture',
				services: options.services,
				settings: options.settings ?? new Settings(),
			},
		}),
	);

	onTestFinished(async () => {
		await ui.dispose();
		chat.dispose();
	});

	const keys = ui.mockInput;
	await keys.typeText('first');
	keys.pressEnter();
	await ui.waitForFrame((s) => s.includes('Reply 1'));

	return {
		ui,
		keys,
		chat,
		sent,
		steered,
		release: () => release(),
		step: () => step(),
	};
}

test('click and ↑ edit queued messages in place; × removes one before delivery', async () => {
	const { ui, keys, sent, release } = await replying();

	for (const text of ['second', 'third', 'fourth']) {
		await keys.typeText(text);
		keys.pressEnter({ ctrl: true });
	}

	const frame = await ui.waitForFrame((s) =>
		s.includes('after the reply · fourth'),
	);

	expect(frame).toContain('^Enter queue');
	const rows = frame.split('\n');

	const row = rows.findIndex((r) =>
		r.includes('after the reply · third'),
	);

	await ui.mockMouse.click(rows[row].indexOf('third'), row);
	await ui.waitForFrame((s) => !s.includes('reply · third'));
	await keys.typeText(' edited');
	keys.pressEnter({ ctrl: true });
	await ui.waitForFrame((s) => s.includes('reply · third edited'));

	keys.pressArrow('up');
	await ui.waitForFrame((s) => !s.includes('reply · fourth'));
	await keys.typeText(' edited');
	keys.pressEnter({ ctrl: true });

	const edited = await ui.waitForFrame((s) =>
		s.includes('reply · fourth edited'),
	);

	expect(edited).toMatch(
		/reply · second.*reply · third edited.*reply · fourth edited/s,
	);
	const lines = edited.split('\n');

	const second = lines.findIndex((line) =>
		line.includes('after the reply · second'),
	);

	await ui.mockMouse.click(lines[second].indexOf('×'), second);
	await ui.waitForFrame((s) => !s.includes('reply · second'));

	release();
	await until(() => sent.length === 2);
	release();
	await until(() => sent.length === 3);
	release();
	await ui.waitForFrame((s) => s.includes('Ask a question'));
	expect(sent).toEqual(['first', 'third edited', 'fourth edited']);
});

test('Enter steers at the next tool step or waits for the next reply if none follows', async () => {
	const { ui, keys, sent, steered, step, release } = await replying();
	await keys.typeText('check tests too');
	keys.pressEnter();
	await ui.waitForFrame((s) =>
		s.includes('next tool step · check tests too'),
	);
	step();
	await ui.waitForFrame(
		(s) =>
			s.includes('after the step') && !s.includes('next tool step ·'),
	);
	expect(steered).toEqual(['check tests too']);

	await keys.typeText('late');
	keys.pressEnter();
	await ui.waitForFrame((s) => s.includes('next tool step · late'));
	release();
	await until(() => sent.length === 2);
	expect(sent).toEqual(['first', 'late']);
	release();
});

test('Alt+Enter queues for terminals without the kitty protocol', async () => {
	const { ui, keys, sent, steered, step, release } = await replying();
	await keys.typeText('and this');
	keys.pressEnter({ meta: true });
	await ui.waitForFrame((s) =>
		s.includes('after the reply · and this'),
	);
	step();
	expect(steered).toEqual([]);
	release();
	await until(() => sent.length === 2);
	expect(sent).toEqual(['first', 'and this']);
	release();
});

test('the Queue setting makes Enter queue and Ctrl+Enter steer', async () => {
	const settings = new Settings();
	settings.set('enter_reply', 'queue');

	const { ui, keys, sent, steered, step, release } = await replying({
		settings,
	});

	await keys.typeText('later');
	keys.pressEnter();
	await keys.typeText('now');
	keys.pressEnter({ ctrl: true });

	const frame = await ui.waitForFrame((s) =>
		s.includes('next tool step · now'),
	);

	expect(frame).toContain('after the reply · later');
	expect(frame).toContain('Enter queue · ^Enter steer');
	step();
	expect(steered).toEqual(['now']);
	release();
	await until(() => sent.length === 2);
	expect(sent).toEqual(['first', 'later']);
	release();
});

test('a queued command holds later messages until its panel closes', async () => {
	const { ui, keys, sent, release } = await replying();
	await keys.typeText('/rewind');
	await ui.waitForFrame((s) => s.includes('after the reply'));
	keys.pressEnter();
	await ui.waitForFrame((s) =>
		s.includes('after the reply · /rewind'),
	);
	await keys.typeText('next');
	keys.pressEnter({ ctrl: true });
	await ui.waitForFrame((s) => s.includes('after the reply · next'));
	release();
	await ui.waitForFrame((s) =>
		s.includes('Rewind conversation + files'),
	);
	expect(sent).toEqual(['first']);
	keys.pressEscape();
	await until(() => sent.length === 2);
	expect(sent).toEqual(['first', 'next']);
	release();
});

test('Esc stops the reply and the queue goes out', async () => {
	const { ui, keys, sent, release } = await replying();
	await keys.typeText('next');
	keys.pressEnter({ ctrl: true });
	await ui.waitForFrame((s) => s.includes('after the reply · next'));
	keys.pressEscape();
	await ui.waitForFrame(
		(s) => s.includes('Stopped.') && s.includes('Reply 2'),
	);
	expect(sent).toEqual(['first', 'next']);
	release();
});

test('mid-turn, safe commands run at once and conversation commands wait in the queue', async () => {
	let fresh = 0;

	const { ui, keys, chat, release } = await replying({
		services: {
			workspace: '/work',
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
			read_file: async () => '',
			web: async () => 'http://127.0.0.1:1/?token=test',
			open_url: async () => false,
			copy_text: async () => true,
			read_clipboard: async () => undefined,
			usage: () => {
				throw new Error('unused');
			},
		},
	});

	await keys.typeText('/ne');
	await ui.waitForFrame((s) =>
		s.includes(
			'/new · Start a fresh workspace session · after the reply',
		),
	);
	keys.pressEnter();
	await ui.waitForFrame((s) => s.includes('after the reply · /new'));
	await keys.typeText('/name First draft');
	keys.pressEnter();
	await ui.waitForFrame((s) =>
		s.includes('Session named · First draft'),
	);
	await keys.typeText('/widgets');
	keys.pressEnter();
	await ui.waitForFrame((s) => s.includes('No live widgets.'));
	expect(fresh).toBe(0);
	release();
	await ui.waitForFrame((s) =>
		s.includes('Started a new workspace session.'),
	);
	expect(fresh).toBe(1);
});

test('commands that change the conversation are flagged and marked while a turn runs', () => {
	const flagged = commands_now(true)
		.filter((c) => c.changes)
		.map((c) => c.id);

	expect(flagged).toEqual([
		'history',
		'resume',
		'new',
		'reload',
		'undo',
		'rewind',
		'compact',
		'eval',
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
