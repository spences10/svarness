import {
	open_ask_socket,
	Questions,
	type AskSocketEvent,
} from '@svarness/ask-user';
import { Conversation, type ChatModel } from '@svarness/core';
import { afterEach, expect, test } from 'vite-plus/test';
import { WebSocket } from 'ws';
import { frame_text } from './extension-routes.ts';
import { start_web, type WebExtension } from './server.svelte.ts';
import { TestSettings } from './test-settings.svelte.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const quiet: ChatModel = { async reply() {} };
const running: { stop(): void }[] = [];

afterEach(() => {
	for (const r of running.splice(0)) r.stop();
});

// The terminal's ask-user part, as apps/terminal/src/extensions/ask-user/web.ts
// builds it.
const part = (questions: Questions): WebExtension => ({
	id: 'ask-user',
	state: () => ({ available: true }),
	socket: (peer) =>
		open_ask_socket(questions, {
			send: (event) => peer.send(JSON.stringify(event)),
		}),
});

async function open(questions: Questions) {
	const conversation = new Conversation({ model: quiet });

	const web = await start_web({
		conversation,
		services: {
			usage: () => {
				throw new Error('none');
			},
			read_file: async () => '',
		},
		settings: new TestSettings(),
		themes: [],
		extensions: [part(questions)],
	});

	running.push(web, { stop: () => conversation.dispose() });
	const base = new URL(web.url);
	const token = base.searchParams.get('token')!;

	return {
		origin: base.origin,
		url: `ws://${base.host}/ext/ask-user/socket`,
		cookie: `svarness_web=${token}`,
	};
}

// A page's socket, with the events it has received.
function page(s: Awaited<ReturnType<typeof open>>) {
	return new Promise<{
		socket: WebSocket;
		events: AskSocketEvent[];
	}>((resolve, reject) => {
		const socket = new WebSocket(s.url, {
			headers: { cookie: s.cookie, origin: s.origin },
		});

		const events: AskSocketEvent[] = [];

		socket.on('message', (m) =>
			events.push(JSON.parse(frame_text(m))),
		);
		socket.on('open', () => resolve({ socket, events }));
		socket.on('error', () => reject(new Error('not opened')));
	});
}

async function until(done: () => boolean) {
	for (let i = 0; i < 100 && !done(); i++) await sleep(10);
}

const spec = {
	question: 'Which package?',
	options: [{ label: 'core' }, { label: 'web' }],
	multiple: false,
	free_text: true,
};

test('the page is told a question is waiting, and its answer reaches the tool', async () => {
	const questions = new Questions();
	const s = await open(questions);

	const state = await fetch(`${s.origin}/ext/ask-user/state`, {
		headers: { cookie: s.cookie },
	});

	expect(await state.json()).toEqual({ available: true });

	const { socket, events } = await page(s);
	await until(() => events.length === 1);
	expect(events).toEqual([{ kind: 'idle' }]);

	const answer = questions.ask(spec, new AbortController().signal);
	await until(() => events.length === 2);
	const ask = events[1];

	if (ask.kind !== 'ask') throw new Error('no question');
	expect(ask.ask.question).toBe('Which package?');

	socket.send(
		JSON.stringify({
			kind: 'answer',
			id: ask.ask.id,
			picked: ['web'],
		}),
	);

	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['web'],
		text: undefined,
	});

	await until(() => events.length === 3);
	expect(events[2]).toEqual({ kind: 'idle' });
	socket.close();
});

test('whichever screen answers first wins, and the page sees the question clear', async () => {
	const questions = new Questions();
	const { socket, events } = await page(await open(questions));
	const answer = questions.ask(spec, new AbortController().signal);
	await until(() => events.length === 2);

	// The terminal answers; the page's late dismiss changes nothing.
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['core'],
	});

	expect(await answer).toEqual({
		kind: 'answered',
		picked: ['core'],
	});
	await until(() => events.length === 3);
	expect(events.at(-1)).toEqual({ kind: 'idle' });

	socket.send(JSON.stringify({ kind: 'dismiss', id: 1 }));
	await sleep(30);
	expect(events).toHaveLength(3);
	socket.close();
});

test('a page that connects while a question waits is shown it, and dismissing answers it', async () => {
	const questions = new Questions();
	const answer = questions.ask(spec, new AbortController().signal);
	const { socket, events } = await page(await open(questions));

	await until(() => events.length === 1);
	expect(events[0].kind).toBe('ask');

	socket.send(
		JSON.stringify({ kind: 'dismiss', id: questions.pending!.id }),
	);
	expect(await answer).toEqual({ kind: 'dismissed' });
	socket.close();
});
