import { max_text, Questions, type Answer } from '@svarness/ask-user';
import { Conversation, type ChatModel } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import { ask_user } from './index.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const quiet: ChatModel = { async reply() {} };

const options = [
	{ label: 'core', description: 'Conversation state' },
	{ label: 'model' },
	{ label: 'web' },
];

async function screen(questions: Questions) {
	return retry_frame_waits(
		await testRender(App, {
			width: 90,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: new Conversation({ model: quiet }),
				mode: 'Offline fixture',
				extensions: [
					{
						extension: ask_user,
						state: { questions, enabled: () => true },
					},
				],
			},
		}),
	);
}

function put(
	questions: Questions,
	more: { multiple?: boolean; free_text?: boolean } = {},
): Promise<Answer> {
	return questions.ask(
		{
			question: 'Which package?',
			options,
			multiple: more.multiple ?? false,
			free_text: more.free_text ?? true,
		},
		new AbortController().signal,
	);
}

test('a question opens a picker, and Enter on a choice answers it', async () => {
	const questions = new Questions();
	const ui = await screen(questions);
	const answer = put(questions);

	const open = await ui.waitForFrame((f) => f.includes('core'));

	expect(open).toContain('Which package?');
	expect(open).toContain('Conversation state');
	expect(open).toContain('Other…');

	ui.mockInput.pressArrow('down');
	ui.mockInput.pressEnter();

	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['model'],
	});
	await ui.waitForFrame((f) => !f.includes('Which package?'));
	ui.renderer.destroy();
});

test('a question asked before the app mounts opens at once', async () => {
	const questions = new Questions();
	const answer = put(questions, { free_text: false });
	const ui = await screen(questions);

	await ui.waitForFrame((f) => f.includes('Which package?'));
	ui.mockInput.pressEnter();

	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core'],
	});
	ui.renderer.destroy();
});

test('multi-select: Space ticks, the cursor stays, and Enter answers the ticked', async () => {
	const questions = new Questions();
	const ui = await screen(questions);
	const answer = put(questions, { multiple: true });

	await ui.waitForFrame((f) => f.includes('[ ] core'));
	ui.mockInput.pressKey(' ');
	await ui.waitForFrame((f) => f.includes('[x] core'));
	ui.mockInput.pressArrow('down');
	ui.mockInput.pressArrow('down');
	ui.mockInput.pressKey(' ');

	const ticked = await ui.waitForFrame((f) => f.includes('[x] web'));

	// The cursor is on web, not back at the top.
	expect(ticked).toContain('› [x] web');
	ui.mockInput.pressEnter();

	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core', 'web'],
	});
	ui.renderer.destroy();
});

test('Other types an answer of the user words, and Esc goes back to the list', async () => {
	const questions = new Questions();
	const ui = await screen(questions);
	const answer = put(questions);

	await ui.waitForFrame((f) => f.includes('Other…'));
	ui.mockInput.pressArrow('down');
	ui.mockInput.pressArrow('down');
	ui.mockInput.pressArrow('down');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((f) => f.includes('Your answer…'));

	ui.mockInput.pressEscape();
	await ui.waitForFrame((f) => f.includes('Other…'));
	expect(questions.pending).toBeDefined();

	for (let i = 0; i < 3; i++) ui.mockInput.pressArrow('down');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((f) => f.includes('Your answer…'));
	await ui.mockInput.typeText('the db one');
	ui.mockInput.pressEnter();

	expect(await answer).toEqual({
		kind: 'answered',
		picked: [],
		text: 'the db one',
	});
	ui.renderer.destroy();
});

test('an overlong paste stays editable with ticks intact; the full limit is accepted', async () => {
	const questions = new Questions();
	const ui = await screen(questions);
	const answer = put(questions, { multiple: true });
	const limit = 'a'.repeat(max_text);

	try {
		await ui.waitForFrame((f) => f.includes('Other…'));
		ui.mockInput.pressKey(' ');
		await ui.waitForFrame((f) => f.includes('[x] core'));
		ui.mockInput.pressArrow('up');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((f) => f.includes('Your answer…'));
		await ui.mockInput.pasteBracketedText(limit + 'x');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((f) =>
			f.includes(`${max_text + 1}/${max_text}`),
		);
		expect(questions.pending).toBeDefined();
		ui.mockInput.pressBackspace();
		await ui.waitForFrame((f) => f.includes('Enter answer'));
		ui.mockInput.pressEnter();
		expect(await answer).toEqual({
			kind: 'answered',
			picked: ['core'],
			text: limit,
		});
	} finally {
		ui.renderer.destroy();
	}
});

test('Esc dismisses', async () => {
	const questions = new Questions();
	const ui = await screen(questions);
	const answer = put(questions, { free_text: false });

	const open = await ui.waitForFrame((f) => f.includes('core'));

	expect(open).not.toContain('Other…');
	ui.mockInput.pressEscape();

	expect(await answer).toEqual({ kind: 'dismissed' });
	await ui.waitForFrame((f) => !f.includes('Which package?'));
	ui.renderer.destroy();
});

test('an answer from the other screen closes the panel', async () => {
	const questions = new Questions();
	const ui = await screen(questions);
	const answer = put(questions);

	await ui.waitForFrame((f) => f.includes('Which package?'));
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['web'],
	});

	expect(await answer).toEqual({ kind: 'answered', picked: ['web'] });
	await ui.waitForFrame((f) => !f.includes('Which package?'));
	ui.renderer.destroy();
});

test('a question that arrives while settings is open waits for it to close', async () => {
	const questions = new Questions();
	const ui = await screen(questions);

	await ui.mockInput.typeText('/settings');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((f) => f.includes('Settings'));

	const answer = put(questions);
	await sleep(100);

	// Settings stays; the question has not taken its place.
	const during = await ui.waitForFrame(() => true);

	expect(during).toContain('Settings');
	expect(during).not.toContain('Which package?');

	ui.mockInput.pressEscape();
	await ui.waitForFrame((f) => f.includes('Which package?'));
	ui.mockInput.pressEnter();

	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core'],
	});
	ui.renderer.destroy();
});

test('answered elsewhere while it waits, it never opens', async () => {
	const questions = new Questions();
	const ui = await screen(questions);

	await ui.mockInput.typeText('/settings');
	ui.mockInput.pressEnter();
	await ui.waitForFrame((f) => f.includes('Settings'));

	const answer = put(questions);
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	await answer;

	ui.mockInput.pressEscape();
	await ui.waitForFrame((f) => !f.includes('Settings'));
	expect(await ui.waitForFrame(() => true)).not.toContain(
		'Which package?',
	);
	ui.renderer.destroy();
});

test('a waiting question marks the extension as waiting for the user', async () => {
	const questions = new Questions();

	// SAFETY: mount only opens panels through the host.
	const host = {
		open_panel: () => ({ close() {}, waiting: () => false }),
	} as never;

	const part = ask_user.mount(host, {
		questions,
		enabled: () => true,
	});

	expect(part.waiting?.()).toBe(false);
	const answer = put(questions);
	expect(part.waiting?.()).toBe(true);
	questions.answer(questions.pending?.id ?? 0, { kind: 'dismissed' });
	await answer;
	expect(part.waiting?.()).toBe(false);
	part.dispose?.();
});

test('the Questions from the model setting decides whether the model is offered ask_user', () => {
	const questions = new Questions();
	let enabled = true;
	const state = { questions, enabled: () => enabled };
	expect(ask_user.tools?.(state).map((t) => t.name)).toEqual([
		'ask_user',
	]);
	enabled = false;
	expect(ask_user.tools?.(state)).toEqual([]);
});
