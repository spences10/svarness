import type { JsonObject } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { Questions, type Answer } from './questions.ts';
import {
	open_ask_socket,
	parse_ask_command,
	parse_ask_event,
	type AskSocketEvent,
} from './socket.ts';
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

// Starts the tool and waits for the question to be put.
async function asked(
	questions: Questions,
	given: JsonObject,
	signal = live().signal,
) {
	const result = ask_user_tool(questions).run(given, signal);
	await Promise.resolve();

	return result;
}

test('a single choice comes back as the tool result, and the reply shows both', async () => {
	const questions = new Questions();
	const result = asked(questions, args);

	expect(questions.pending?.question).toBe('Which package?');
	expect(questions.pending?.multiple).toBe(false);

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

test('bad arguments are an error to the model, not a question', async () => {
	const questions = new Questions();
	const tool = ask_user_tool(questions);
	const signal = live().signal;

	const cases: JsonObject[] = [
		{},
		{ question: 'q', options: [] },
		{ question: 'q', options: [{ label: '' }] },
		{ question: 'q', options: [{ label: 'a' }, { label: 'a' }] },
	];

	for (const bad of cases) {
		const result = await tool.run(bad, signal);
		expect(result.is_error).toBe(true);
		expect(result.text).toStartWith('Invalid ask_user arguments');
	}

	expect(questions.pending).toBeUndefined();
});

test('a page sees the question, answers it, and sees it clear', async () => {
	const questions = new Questions();
	const sent: AskSocketEvent[] = [];

	const socket = open_ask_socket(questions, {
		send: (e) => sent.push(e),
	});

	expect(sent).toEqual([{ kind: 'idle' }]);

	const result = asked(questions, args);
	const id = questions.pending!.id;
	expect(sent.at(-1)?.kind).toBe('ask');

	socket.message('not json');
	socket.message(new Uint8Array(2));
	expect(questions.pending).toBeDefined();

	socket.message(
		JSON.stringify({ kind: 'answer', id, picked: ['web'] }),
	);

	expect((await result).text).toBe('The user chose: web.');
	expect(sent.at(-1)).toEqual({ kind: 'idle' });

	socket.close();
	const count = sent.length;
	void asked(questions, args);
	expect(sent).toHaveLength(count);
});

test('frames parse only when they are the protocol', () => {
	expect(parse_ask_event('not json')).toBeUndefined();
	expect(parse_ask_command('not json')).toBeUndefined();
	expect(parse_ask_event('{"kind":"idle"}')).toEqual({
		kind: 'idle',
	});
	expect(parse_ask_event('{"kind":"other"}')).toBeUndefined();

	expect(parse_ask_command('{"kind":"dismiss","id":3}')).toEqual({
		kind: 'dismiss',
		id: 3,
	});
	expect(
		parse_ask_command('{"kind":"answer","id":3}'),
	).toBeUndefined();
});

const spec = (question: string) => ({
	question,
	options: [{ label: 'yes' }, { label: 'no' }],
	multiple: false,
	free_text: false,
});

const settled = () =>
	new Promise((resolve) => setTimeout(resolve, 0));

test('ask_in_turn waits behind the question that is waiting, in the order asked', async () => {
	const questions = new Questions();
	const first = questions.ask(spec('one'), live().signal);
	const second = questions.ask_in_turn(spec('two'), live().signal);
	const third = questions.ask_in_turn(spec('three'), live().signal);

	await settled();
	expect(questions.pending?.question).toBe('one');
	// `ask` itself still refuses while one is waiting.
	expect(() => questions.ask(spec('four'), live().signal)).toThrow(
		'Another question',
	);

	const yes: Answer = { kind: 'answered', picked: ['yes'] };

	questions.answer(questions.pending!.id, yes);
	expect(await first).toEqual(yes);
	await settled();
	expect(questions.pending?.question).toBe('two');
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	expect(await second).toEqual({ kind: 'dismissed' });
	await settled();
	expect(questions.pending?.question).toBe('three');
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
	expect(questions.pending?.question).toBe('one');
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	await first;
	expect(questions.pending).toBeUndefined();
});
