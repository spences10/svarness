import {
	ask_user_tool,
	extension_ui,
	max_text,
	Questions,
	type AskOption,
	type AskSpec,
} from '@svarness/ask-user';
import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import { setTimeout as sleep } from 'node:timers/promises';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import App from '../../app.svelte';
import { retry_frame_waits } from '../../test/frames.ts';
import type { Extension } from '../extension.ts';
import { ask_user } from './index.ts';

const quiet: ChatModel = { async reply() {} };
const question = 'Which package?';

const options: AskOption[] = [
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
	const seen: string[] = [];

	const observer: Extension = {
		id: 'observer',
		commands: [],
		mount: () => ({
			key(event) {
				seen.push(event.name);

				return false;
			},
		}),
	};

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 90,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: new Conversation({ model: quiet }),
				mode: 'Offline fixture',
				extensions: [
					{ extension: observer, state: undefined },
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

	const prompts = extension_ui(
		questions,
		new AbortController().signal,
		() => {},
	);

	return { ui, questions, keys, frame, closed, other, prompts, seen };
}

const group = {
	questions: [
		{ title: 'Package', question, options },
		{
			title: 'Checks',
			question: 'Which checks?',
			multi_select: true,
			options: [{ label: 'Lint' }, { label: 'Tests' }],
		},
	],
} as const;

test.each([40, 110])(
	'answer tabs out of order, edit and submit together at %i columns',
	async (width) => {
		const { ui, questions, keys, frame, closed, other } =
			await screen();

		ui.resize(width, 24);

		const result = ask_user_tool(questions).run(
			group,
			new AbortController().signal,
		);

		expect(await frame('1/2')).toContain('Checks');
		await keys.typeText('mod');
		await frame('› model');
		keys.pressTab();
		await frame('[ ] Lint');
		keys.pressKey(' ');
		await frame('[x] Lint');
		await other();
		await keys.typeText('Build');
		keys.pressTab({ shift: true });
		expect(await frame('› model')).not.toContain(
			'Conversation state',
		);
		keys.pressTab();
		await frame('Build');
		keys.pressEnter();
		expect(await frame('› model')).toContain('✓ Checks');
		keys.pressEnter();
		const review = await frame('Review answers');
		expect(review).toContain('Lint; Build');
		expect(questions.pending).toBeDefined();
		keys.pressTab();
		await frame('› model');

		for (let i = 0; i < 3; i++) keys.pressBackspace();
		await frame('Conversation state');
		keys.pressArrow('down');
		keys.pressEnter();
		expect(await frame('Review answers')).toContain('web');
		keys.pressEnter();
		const done = await result;
		expect(JSON.parse(done.text)).toEqual([
			{ question, picked: ['web'] },
			{ question: 'Which checks?', picked: ['Lint'], text: 'Build' },
		]);
		expect(done.shown).toContain('Lint; Build');
		await closed();
	},
);

test.each([40, 110])(
	'an extension form mixes text, single and multiple choices at %i columns',
	async (width) => {
		const { ui, prompts, keys, frame, closed, other } =
			await screen();

		ui.resize(width, 24);

		const result = prompts.form([
			{ title: 'Name', question: 'Your name?' },
			{ ...group.questions[0], free_text: false },
			group.questions[1],
		]);

		expect(await frame('Your answer…')).toContain('Your name?');
		await keys.typeText('Ana');
		keys.pressEnter();
		expect(await frame('Conversation state')).not.toContain('Other…');
		keys.pressEnter();
		await frame('[ ] Lint');
		keys.pressKey(' ');
		await frame('[x] Lint');
		await other();
		await keys.typeText('Build');
		keys.pressEnter();
		const review = await frame('Review answers');
		expect(review).toContain('Ana');
		expect(review).toContain('Lint; Build');
		keys.pressEnter();
		expect(await result).toEqual([
			{ picked: [], text: 'Ana' },
			{ picked: ['core'] },
			{ picked: ['Lint'], text: 'Build' },
		]);
		await closed();
	},
);

test.each([40, 110])(
	'a secret stays out of frames, reviews and extension keys at %i columns',
	async (width) => {
		const { ui, prompts, keys, frame, seen } = await screen();
		ui.resize(width, 24);
		const dismissed = prompts.secret('Token?');
		await frame('Paste or type a secret…');
		await keys.typeText('omit');
		expect(await frame('••••')).not.toContain('omit');
		keys.pressEscape();
		expect(await dismissed).toBeUndefined();
		await ui.waitForFrame((f) => !f.includes('Token?'));

		const answer = prompts.secret('Key?');
		await frame('Paste or type a secret…');
		await keys.typeText('private');
		await keys.pasteBracketedText('value');
		expect(await frame('••••••••••••')).not.toMatch(/private|value/);
		keys.pressEnter();
		expect(await answer).toBe('privatevalue');
		const closed = await ui.waitForFrame((f) => !f.includes('Key?'));
		expect(closed).not.toMatch(/private|value|Review answers/);
		keys.pressKey('\x1b[112;1:3u'); // Late release of p.
		keys.pressKey('b');
		await frame('│ b');
		expect(seen).toEqual(['b']);
	},
);

test('click a tab or review row to edit, then dismiss without sending drafts', async () => {
	const { ui, questions, keys, frame } = await screen();

	async function click(label: string) {
		const rows = (await frame(label)).split('\n');
		const y = rows.findIndex((line) => line.includes(label));
		await ui.mockMouse.click(rows[y].indexOf(label), y);
	}

	const result = ask_user_tool(questions).run(
		group,
		new AbortController().signal,
	);

	await click('Checks');
	await frame('2/2');
	keys.pressEnter();
	await frame('1/2');
	keys.pressEnter();
	await frame('Review answers');
	await click('Which checks?');
	await frame('2/2');
	keys.pressEnter();
	await frame('Review answers');
	keys.pressEscape();
	const done = await result;
	expect(done.text).toContain('dismissed');
	expect(done.shown).not.toMatch(/core|Lint/);
	expect(questions.pending).toBeUndefined();
});

test('a full set of tabs can be reviewed on a short screen', async () => {
	const { ui, questions, frame, keys } = await screen();
	ui.resize(40, 16);

	const items = Array.from({ length: 8 }, (_, i) => ({
		question: `Package ${i + 1}?`,
		options,
		multiple: false,
		free_text: false,
	}));

	const result = questions.ask(items, new AbortController().signal);

	for (const item of items) {
		await frame(item.question);
		keys.pressEnter();
	}

	const first = await frame('Review answers');
	expect(first).toContain('Package 1?');
	expect(first).not.toContain('Package 8?');
	keys.pressKey('\x1b[F'); // End
	await frame('Package 8?');
	keys.pressEnter();
	expect(await result).toMatchObject({
		kind: 'submitted',
		answers: items.map(() => ({ picked: ['core'] })),
	});
});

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
