import type { JsonObject } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { extension_ui } from './extension.ts';
import { Questions, type Answer } from './questions.ts';
import { ask_user_tool } from './tool.ts';

const live = () => new AbortController();

const args: JsonObject = {
	question: 'Which package?',
	options: [
		{ label: 'core', description: 'Conversation state' },
		{ label: 'model' },
		{ label: 'web' },
	],
};

function asked(
	questions: Questions,
	given: JsonObject,
	signal = live().signal,
) {
	const tool = ask_user_tool((turn) =>
		extension_ui(questions, turn, () => {}),
	);

	return tool.run(given, signal);
}

test('a single choice comes back as the tool result, and the reply shows both', async () => {
	const questions = new Questions();
	const result = asked(questions, args);

	expect(questions.pending?.items[0].question).toBe('Which package?');
	expect(questions.pending?.items[0].multiple).toBe(false);

	expect(
		questions.answer(questions.pending!.id, {
			kind: 'answered',
			picked: ['model'],
		}),
	).toBe(true);

	expect(await result).toEqual({
		text: 'The user chose: model.',
		shown: '> **Asked:** Which package?\n> **Answered:** model',
	});
	expect(questions.pending).toBeUndefined();
});

test('several choices and typed words are told together', async () => {
	const questions = new Questions();
	const result = asked(questions, { ...args, multi_select: true });

	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['core', 'web'],
		text: 'and docs',
	});

	const done = await result;

	expect(done.text).toBe(
		'The user chose: core; web.\nThe user typed: and docs',
	);
	expect(done.shown).toContain('**Answered:** core; web; and docs');
});

test('Esc dismisses: the model is told to carry on, and nothing is an error', async () => {
	const questions = new Questions();
	const result = asked(questions, args);

	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	const done = await result;

	expect(done.text).toContain('dismissed the question');
	expect(done.text).toContain('Carry on');
	expect(done.is_error).toBeUndefined();
	expect(done.shown).toContain('*Dismissed*');
});

test('stopping the turn cancels the wait and clears the question', async () => {
	const questions = new Questions();
	const stop = live();
	const result = asked(questions, args, stop.signal);
	const seen: (number | undefined)[] = [];
	questions.listen(() => seen.push(questions.pending?.id));

	stop.abort();
	const done = await result;

	expect(done.text).toContain('stopped');
	expect(done.shown).toBeUndefined();
	expect(questions.pending).toBeUndefined();
	expect(seen).toEqual([undefined]);

	// Already stopped: it never asks.
	expect((await asked(questions, args, stop.signal)).text).toContain(
		'stopped',
	);
	expect(questions.pending).toBeUndefined();
});

test('an answer that does not fit, or is late, changes nothing', async () => {
	const questions = new Questions();
	const result = asked(questions, { ...args, free_text: false });
	const id = questions.pending!.id;

	const bad: Answer[] = [
		{ kind: 'answered', picked: ['nope'] },
		{ kind: 'answered', picked: ['core', 'web'] },
		{ kind: 'answered', picked: [] },
		{ kind: 'answered', picked: ['core'], text: 'typed' },
	];

	for (const answer of bad)
		expect(questions.answer(id, answer)).toBe(false);

	expect(questions.answer(id + 1, { kind: 'dismissed' })).toBe(false);
	expect(questions.pending?.id).toBe(id);

	questions.answer(id, { kind: 'dismissed' });
	await result;
	expect(questions.answer(id, { kind: 'dismissed' })).toBe(false);
});

test('a second model question fails instead of queuing behind the first', async () => {
	const questions = new Questions();
	const first = asked(questions, args);
	const id = questions.pending!.id;

	await expect(asked(questions, args)).rejects.toThrow(
		'Another question',
	);
	expect(questions.answer(id, { kind: 'dismissed' })).toBe(true);
	await first;
	expect(questions.pending).toBeUndefined();
});

test('a form waits for one valid answer per tab and releases no answers if stopped', async () => {
	const questions = new Questions();
	const turn = live();

	const result = asked(
		questions,
		{
			questions: [
				args,
				{ ...args, question: 'Also?', free_text: false },
			],
		},
		turn.signal,
	);

	const id = questions.pending!.id;
	const first = { picked: ['core'] };
	expect(questions.answer(id, { kind: 'answered', ...first })).toBe(
		false,
	);
	expect(
		questions.answer(id, { kind: 'submitted', answers: [first] }),
	).toBe(false);
	expect(
		questions.answer(id, {
			kind: 'submitted',
			answers: [first, { picked: [], text: 'other' }],
		}),
	).toBe(false);
	expect(questions.pending?.id).toBe(id);
	turn.abort();
	expect((await result).text).toContain('stopped');
	expect(questions.pending).toBeUndefined();
});

test('bad arguments are an error to the model, not a question', async () => {
	const questions = new Questions();

	const cases: JsonObject[] = [
		{},
		{ question: 'q' },
		{ question: 'q', options: [] },
		{ question: 'q', options: [{ label: '' }] },
		{ question: 'q', options: [{ label: 'a' }, { label: 'a' }] },
		{ questions: [args] },
		{ questions: Array(9).fill(args) },
		{ questions: [args, { ...args, options: [] }] },
		{ ...args, questions: [args, args] },
	];

	for (const bad of cases) {
		const result = await asked(questions, bad);
		expect(result.is_error).toBe(true);
		expect(result.text).toStartWith('Invalid ask_user arguments');
	}

	expect(questions.pending).toBeUndefined();
});

const spec = (question: string) => ({
	question,
	options: [{ label: 'yes' }, { label: 'no' }],
	multiple: false,
	free_text: false,
});

const settled = () =>
	new Promise((resolve) => setTimeout(resolve, 0));

test('masked answers cannot be sent to a review screen', () => {
	const questions = new Questions();

	const secret = {
		...spec('Token?'),
		options: [],
		masked: true,
		free_text: true,
	};

	expect(() =>
		questions.ask([spec('Save?'), secret], live().signal),
	).toThrow('single text prompt');
	expect(questions.pending).toBeUndefined();
});

test('ask_in_turn waits behind the question that is waiting, in the order asked', async () => {
	const questions = new Questions();
	const first = questions.ask(spec('one'), live().signal);
	const second = questions.ask_in_turn(spec('two'), live().signal);
	const third = questions.ask_in_turn(spec('three'), live().signal);

	await settled();
	expect(questions.pending?.items[0].question).toBe('one');
	// `ask` itself still refuses while one is waiting.
	expect(() => questions.ask(spec('four'), live().signal)).toThrow(
		'Another question',
	);

	const yes: Answer = { kind: 'answered', picked: ['yes'] };

	questions.answer(questions.pending!.id, yes);
	expect(await first).toEqual(yes);
	await settled();
	expect(questions.pending?.items[0].question).toBe('two');
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	expect(await second).toEqual({ kind: 'dismissed' });
	await settled();
	expect(questions.pending?.items[0].question).toBe('three');
	questions.answer(questions.pending!.id, yes);
	expect(await third).toEqual(yes);
	expect(questions.pending).toBeUndefined();
});

test('ask_in_turn stopped while it waits its turn is never put', async () => {
	const questions = new Questions();
	const turn = live();
	const first = questions.ask(spec('one'), live().signal);
	const second = questions.ask_in_turn(spec('two'), turn.signal);

	await settled();
	turn.abort();
	expect(await second).toEqual({ kind: 'stopped' });
	expect(questions.pending?.items[0].question).toBe('one');
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	await first;
	expect(questions.pending).toBeUndefined();
});
