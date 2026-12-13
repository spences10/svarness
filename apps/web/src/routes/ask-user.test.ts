import {
	open_ask_socket,
	parse_ask_event,
	Questions,
} from '@svarness/ask-user';
import { once } from 'node:events';
import { expect, test } from 'vite-plus/test';
import { extension_page } from '../test/extension.ts';

const spec = {
	question: 'Which package?',
	options: [{ label: 'core' }, { label: 'web' }],
	multiple: false,
	free_text: true,
};

async function page(questions: Questions) {
	const { get, connect } = await extension_page({
		id: 'ask-user',
		state: () => ({ available: true }),
		socket: (peer) =>
			open_ask_socket(questions, {
				send: (event) => peer.send(JSON.stringify(event)),
			}),
	});

	const { socket, next } = await connect();
	const event = async () => parse_ask_event(await next());

	async function question() {
		const message = await event();

		if (message?.kind !== 'ask') throw new Error('no question');

		return message.ask;
	}

	return { get, socket, event, question };
}

test('the page is told a question is waiting, and its answer reaches the tool', async () => {
	const questions = new Questions();
	const { get, socket, event, question } = await page(questions);
	const state = await get('/ext/ask-user/state');
	expect(await state.json()).toEqual({ available: true });
	expect(await event()).toEqual({ kind: 'idle' });

	const answer = questions.ask(spec, new AbortController().signal);
	const ask = await question();
	expect(ask.question).toBe('Which package?');
	socket.send(
		JSON.stringify({ kind: 'answer', id: ask.id, picked: ['web'] }),
	);
	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['web'],
		text: undefined,
	});
	expect(await event()).toEqual({ kind: 'idle' });
});

test('a terminal answer clears the page and a late dismiss cannot close the next question', async () => {
	const questions = new Questions();
	const { socket, event, question } = await page(questions);
	expect(await event()).toEqual({ kind: 'idle' });
	const answer = questions.ask(spec, new AbortController().signal);
	const first = await question();
	const choice = { kind: 'answered', picked: ['core'] } as const;
	questions.answer(first.id, choice);
	expect(await answer).toEqual(choice);
	expect(await event()).toEqual({ kind: 'idle' });

	// The pong confirms the server handled the late dismiss while idle.
	// The next event must be the new question, not another idle event.
	const late = JSON.stringify({ kind: 'dismiss', id: first.id });
	socket.send(late);
	socket.ping();
	await once(socket, 'pong');

	const next = questions.ask(spec, new AbortController().signal);
	const second = await question();
	socket.send(late);
	socket.send(
		JSON.stringify({
			kind: 'answer',
			id: second.id,
			picked: ['web'],
		}),
	);
	expect(await next).toMatchObject({
		kind: 'answered',
		picked: ['web'],
	});
	expect(await event()).toEqual({ kind: 'idle' });
});

test('a page that connects while a question waits is shown it, and dismissing answers it', async () => {
	const questions = new Questions();
	const answer = questions.ask(spec, new AbortController().signal);
	const { socket, question } = await page(questions);
	const { id } = await question();
	socket.send(JSON.stringify({ kind: 'dismiss', id }));
	expect(await answer).toEqual({ kind: 'dismissed' });
});
