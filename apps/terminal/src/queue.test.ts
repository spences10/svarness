import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { ChatModel } from '@svarness/domain';
import { until } from '@svarness/test-support';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';
import { click_on } from './transcript/test-transcript.ts';

// Leave the first reply running. Each tool step takes steering messages;
// releasing the reply lets the app send the next queued message.
async function replying(settings = new Settings()) {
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

	const { chat, session, close } = open_test_session(model);
	onTestFinished(close);

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 96,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline fixture',
				services: session.services,
				settings,
			},
		}),
	);

	onTestFinished(() => ui.dispose());

	const keys = ui.mockInput;
	await keys.typeText('first');
	keys.pressEnter({ ctrl: true });
	await ui.waitForFrame((s) => s.includes('Reply 1'));

	return {
		ui,
		keys,
		services: session.services,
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
	await click_on(ui, frame, 'third');
	await ui.waitForFrame((s) => !s.includes('reply · third'));
	await keys.typeText(' edited');
	keys.pressEnter({ ctrl: true });
	await ui.waitForFrame((s) => s.includes('reply · third edited'));

	// The next message must not inherit the edited item's position.
	await keys.typeText('fifth');
	keys.pressEnter({ ctrl: true });
	await ui.waitForFrame((s) => s.includes('reply · fifth'));
	keys.pressArrow('up');
	await ui.waitForFrame((s) => !s.includes('reply · fifth'));
	await keys.typeText(' edited');
	keys.pressEnter({ ctrl: true });

	const edited = await ui.waitForFrame((s) =>
		s.includes('reply · fifth edited'),
	);

	expect(edited).toMatch(
		/reply · second.*reply · third edited.*reply · fourth.*reply · fifth edited/s,
	);
	await click_on(ui, edited, '× after the reply · second');
	await ui.waitForFrame((s) => !s.includes('reply · second'));

	for (const count of [2, 3, 4]) {
		release();
		await until(() => sent.length === count);
	}

	release();
	await ui.waitForFrame((s) => s.includes('Ask a question'));
	expect(sent).toEqual([
		'first',
		'third edited',
		'fourth',
		'fifth edited',
	]);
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

	const { ui, keys, sent, steered, step, release } =
		await replying(settings);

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
	const { ui, keys, services, release } = await replying();
	const original = services.current_session();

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
	expect(services.current_session()).toBe(original);
	expect(services.session_title()?.title).toBe('First draft');
	release();
	await ui.waitForFrame((s) =>
		s.includes('Started a new workspace session.'),
	);
	expect(services.current_session()).not.toBe(original);
	expect(services.session_title()).toBeUndefined();
});
