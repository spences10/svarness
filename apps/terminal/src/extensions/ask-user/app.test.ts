import {
	max_text,
	Questions,
	type AskSpec,
} from '@svarness/ask-user';
import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import { setTimeout as sleep } from 'node:timers/promises';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import { ask_user } from './index.ts';

const quiet: ChatModel = { async reply() {} };
const question = 'Which package?';

const options = [
	{ label: 'core', description: 'Conversation state' },
	{ label: 'model' },
	{ label: 'web' },
];

function put(
	questions: Questions,
	more: Partial<AskSpec> = {},
	signal = new AbortController().signal,
) {
	return questions.ask(
		{ question, options, multiple: false, free_text: true, ...more },
		signal,
	);
}

async function screen(questions = new Questions()) {
	const ui = retry_frame_waits(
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

	onTestFinished(() => ui.dispose());
	const keys = ui.mockInput;

	const frame = (text: string) =>
		ui.waitForFrame((f) => f.includes(text));

	const closed = () => ui.waitForFrame((f) => !f.includes(question));

	async function other() {
		keys.pressArrow('up');
		keys.pressEnter();
		await frame('Your answer…');
	}

	return { ui, questions, keys, frame, closed, other };
}

test('a question opens a picker, and Enter on a choice answers it', async () => {
	const { questions, keys, frame, closed } = await screen();
	const answer = put(questions);
	const open = await frame('core');
	expect(open).toContain(question);
	expect(open).toContain('Conversation state');
	expect(open).toContain('Other…');

	keys.pressArrow('down');
	keys.pressEnter();
	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['model'],
	});
	await closed();
});

test('a question wider than the title in cells stays visible on resize', async () => {
	const { ui, questions, keys, frame, other } = await screen();
	// 45 characters but 48 cells. The title needs six more for its border.
	const prompt = 'Which package contains 日本語 translation tests?';
	const answer = put(questions, { question: prompt });
	expect(await frame('Other…')).toContain(prompt);
	ui.resize(54, 24);
	expect(await frame('Other…')).toMatch(/┌.*Which package.*tests\?/);
	ui.resize(52, 24);
	const narrow = await frame('Other…');
	expect(narrow).toContain('Question');
	expect(narrow).toContain(prompt);

	await other();
	ui.resize(36, 24);
	expect(await frame('Your answer…')).toMatch(
		/Which package.*日本語.*\n.*tests\?/,
	);
	keys.pressEscape();
	await frame('Other…');
	keys.pressEscape();
	await answer;
});

test('a question asked before the app mounts opens at once', async () => {
	const questions = new Questions();
	const answer = put(questions, { free_text: false });
	const { keys, frame } = await screen(questions);
	await frame(question);
	keys.pressEnter();
	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core'],
	});
});

test('multi-select: Space ticks, the cursor stays, and Enter answers the ticked', async () => {
	const { questions, keys, frame } = await screen();
	const answer = put(questions, { multiple: true });
	await frame('[ ] core');
	keys.pressKey(' ');
	await frame('[x] core');
	keys.pressArrow('down');
	keys.pressArrow('down');
	keys.pressKey(' ');

	// The cursor is on web, not back at the top.
	expect(await frame('[x] web')).toContain('› [x] web');
	keys.pressEnter();
	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core', 'web'],
	});
});

test('Other types an answer of the user words, and Esc goes back to the list', async () => {
	const { questions, keys, frame, other } = await screen();
	const answer = put(questions);
	await frame('Other…');
	await other();
	keys.pressEscape();
	await frame('Other…');
	expect(questions.pending).toBeDefined();

	await other();
	await keys.typeText('the db one');
	keys.pressEnter();
	expect(await answer).toEqual({
		kind: 'answered',
		picked: [],
		text: 'the db one',
	});
});

test('an overlong paste stays editable with ticks intact; the full limit is accepted', async () => {
	const { questions, keys, frame, other } = await screen();
	const answer = put(questions, { multiple: true });
	const limit = 'a'.repeat(max_text);

	await frame('Other…');
	keys.pressKey(' ');
	await frame('[x] core');
	await other();
	await keys.pasteBracketedText(limit + 'x');
	keys.pressEnter();
	await frame(`${max_text + 1}/${max_text}`);
	expect(questions.pending).toBeDefined();
	keys.pressBackspace();
	await frame('Enter answer');
	keys.pressEnter();
	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core'],
		text: limit,
	});
});

test('Esc dismisses', async () => {
	const { questions, keys, frame, closed } = await screen();
	const answer = put(questions, { free_text: false });
	expect(await frame('core')).not.toContain('Other…');
	keys.pressEscape();
	expect(await answer).toEqual({ kind: 'dismissed' });
	await closed();
});

test('stopping the turn closes the question panel', async () => {
	const { questions, frame, closed } = await screen();
	const turn = new AbortController();
	const answer = put(questions, {}, turn.signal);
	await frame(question);
	turn.abort();
	expect(await answer).toEqual({ kind: 'stopped' });
	await closed();
});

async function behind_settings(signal?: AbortSignal) {
	const screen_state = await screen();
	const { keys, frame, questions } = screen_state;
	await keys.typeText('/settings');
	keys.pressEnter();
	await frame('Settings');

	return { ...screen_state, answer: put(questions, {}, signal) };
}

test('a question that arrives while settings is open waits for it to close', async () => {
	const { ui, keys, frame, answer } = await behind_settings();
	await sleep(100);
	const during = await ui.waitForFrame(() => true);
	expect(during).toContain('Settings');
	expect(during).not.toContain(question);

	keys.pressEscape();
	await frame(question);
	keys.pressEnter();
	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core'],
	});
});

test('a stopped question never opens after settings closes', async () => {
	const turn = new AbortController();
	const { ui, keys, answer } = await behind_settings(turn.signal);
	turn.abort();
	expect(await answer).toEqual({ kind: 'stopped' });

	keys.pressEscape();
	await ui.waitForFrame((f) => !f.includes('Settings'));
	expect(await ui.waitForFrame(() => true)).not.toContain(question);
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
