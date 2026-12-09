import { expect, test } from 'vite-plus/test';
import { until } from '@svarness/test-support';
import {
	Conversation,
	MessageQueue,
	type ChatModel,
	type QueueMode,
	type ReplyInput,
} from './index.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const image = {
	name: 'a.png',
	mime: 'image/png',
	data: 'AA==',
	bytes: 1,
};

// A model that waits for release() on each reply, and records what it got.
function held() {
	const inputs: ReplyInput[] = [];
	let release: () => void = () => {};

	const model: ChatModel = {
		reply(input) {
			inputs.push(input);
			input.on_event({ type: 'text', delta: 'ok' });

			return new Promise<void>((resolve, reject) => {
				release = resolve;
				input.signal.addEventListener('abort', () =>
					reject(input.signal.reason),
				);
			});
		},
	};

	return { model, inputs, release: () => release() };
}

const users = (chat: Conversation) =>
	chat.messages.filter((m) => m.role === 'user').map((m) => m.text);

test('the queue keeps order, takes the newest or a chosen item, and keeps images', () => {
	const queue = new MessageQueue();
	const a = queue.add('first', [image])!;
	queue.add('  ');
	const b = queue.add('second')!;
	queue.add('third');

	expect(queue.items.map((i) => i.text)).toEqual([
		'first',
		'second',
		'third',
	]);
	expect(queue.take()?.text).toBe('third');
	expect(queue.take(b.id)?.text).toBe('second');
	expect(queue.take(99)).toBeUndefined();
	expect(queue.shift()).toEqual([{ ...a, images: [image] }]);
	expect(queue.items).toEqual([]);
});

test('an item taken to edit goes back to its place, or the front if the rest went out', () => {
	const queue = new MessageQueue();
	queue.add('a');
	const b = queue.add('b')!;
	queue.add('c');

	const taken = queue.take(b.id)!;
	expect(taken.before).toBe(b.id + 1);
	queue.add('b edited', [], 'message', taken.before);
	expect(queue.items.map((i) => i.text)).toEqual([
		'a',
		'b edited',
		'c',
	]);

	// The newest has nothing after it: it goes back to the end.
	const last = queue.take()!;
	expect(last.before).toBeUndefined();
	queue.add('c edited', [], 'message', last.before);
	expect(queue.items.at(-1)?.text).toBe('c edited');

	// The item it stood before has been sent: it goes first.
	const first = queue.take(queue.items[0].id)!;
	queue.shift();
	queue.add('a edited', [], 'message', first.before);
	expect(queue.items.map((i) => i.text)).toEqual([
		'a edited',
		'c edited',
	]);
});

test('queued messages go out in order after the turn, with their images', async () => {
	const { model, inputs, release } = held();
	const chat = new Conversation({ model });

	void chat.send('one');
	chat.enqueue('two', [image]);
	chat.enqueue('three');
	expect(chat.queue.items).toHaveLength(2);
	release();
	await until(() => inputs.length === 2);
	expect(chat.queue.items.map((i) => i.text)).toEqual(['three']);
	expect(chat.messages.at(-2)?.images).toEqual([image]);
	release();
	await until(() => inputs.length === 3);
	release();
	await until(
		() => chat.phase === 'idle' && !chat.queue.items.length,
	);
	expect(users(chat)).toEqual(['one', 'two', 'three']);
	chat.dispose();
});

test('a steering message joins the running turn at the next tool step', async () => {
	let steered: unknown;
	let tool_step!: () => void;

	const model: ChatModel = {
		async reply(input) {
			input.on_event({ type: 'text', delta: 'Looking' });
			await new Promise<void>((resolve) => (tool_step = resolve));
			steered = input.steer?.() ?? [];
			input.on_event({ type: 'text', delta: 'Done' });
		},
	};

	const chat = new Conversation({ model });
	const sent = chat.send('look');
	chat.enqueue('also the tests', [image], 'steer');
	expect(chat.queue.items[0].kind).toBe('steer');
	tool_step();
	await sent;

	expect(steered).toEqual([
		{ role: 'user', text: 'also the tests', images: [image] },
	]);
	expect(chat.messages.map((m) => [m.role, m.text])).toEqual([
		['user', 'look'],
		['assistant', 'Looking'],
		['user', 'also the tests'],
		['assistant', 'Done'],
	]);
	expect(chat.queue.items).toEqual([]);
	expect(chat.turns).toHaveLength(2);
	chat.dispose();
});

test('steering with no further tool step waits in the queue for the next turn', async () => {
	const { model, inputs, release } = held();
	const chat = new Conversation({ model });

	void chat.send('one');
	chat.enqueue('steer me', [], 'steer');
	release();
	await until(() => inputs.length === 2);
	expect(users(chat)).toEqual(['one', 'steer me']);
	release();
	await until(() => chat.phase === 'idle');
	chat.dispose();
});

test('steering while idle sends at once', async () => {
	const { model, inputs, release } = held();
	const chat = new Conversation({ model });

	chat.enqueue('now', [], 'steer');
	await until(() => inputs.length === 1);
	expect(users(chat)).toEqual(['now']);
	release();
	chat.dispose();
});

test('stopping a reply sends the queue next', async () => {
	const { model, inputs, release } = held();
	const chat = new Conversation({ model });

	void chat.send('long');
	chat.enqueue('after');
	chat.stop();
	await until(() => inputs.length === 2);
	expect(chat.messages[1].text).toContain('Stopped.');
	expect(users(chat)).toEqual(['long', 'after']);
	release();
	chat.dispose();
});

test('queued commands run in order between messages through the app', async () => {
	const { model, inputs, release } = held();
	const chat = new Conversation({ model });
	const ran: string[] = [];

	chat.run_queued_command = async (text) => {
		ran.push(`${text} after ${users(chat).length}`);
	};

	void chat.send('one');
	chat.enqueue('/new', [], 'command');
	chat.enqueue('two');
	release();
	await until(() => inputs.length === 2);
	expect(ran).toEqual(['/new after 1']);
	release();
	await until(() => chat.phase === 'idle');
	chat.dispose();
});

test('the queue waits while the app holds it, and goes on when resumed', async () => {
	const { model, inputs, release } = held();
	const chat = new Conversation({ model });
	let holding = false;

	chat.run_queued_command = () => {
		holding = true;
	};

	chat.queue_paused = () => holding;
	void chat.send('one');
	chat.enqueue('/rewind', [], 'command');
	chat.enqueue('two');
	release();
	await until(() => holding);
	await sleep(30);
	expect(inputs).toHaveLength(1);
	expect(chat.queue.items.map((i) => i.text)).toEqual(['two']);

	holding = false;
	chat.resume_queue();
	await until(() => inputs.length === 2);
	release();
	chat.dispose();
});

test('a queued message whose send fails stays queued until a turn succeeds', async () => {
	let fail = true;

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				if (fail) throw new Error('offline');
				on_event({ type: 'text', delta: 'ok' });
			},
		},
	});

	chat.enqueue('first');
	await until(() => !!chat.error);
	await sleep(20);
	expect(chat.queue.items.map((i) => i.text)).toEqual(['first']);
	fail = false;
	await chat.send('retry');
	await until(
		() => !chat.queue.items.length && chat.phase === 'idle',
	);
	expect(users(chat)).toEqual(['retry', 'first']);
	chat.dispose();
});

// A model that hits its round limit once and reports the answer.
function limited() {
	const answers: boolean[] = [];
	let input!: ReplyInput;

	const model: ChatModel = {
		async reply(turn) {
			input = turn;
			turn.on_event({ type: 'text', delta: 'Working' });
			const go = await turn.on_round_limit!();
			answers.push(go);
			turn.signal.throwIfAborted();
			turn.on_event({ type: 'text', delta: ' · more' });
		},
	};

	return { model, answers, input: () => input };
}

test('a turn at its round limit waits; continue_turn goes on', async () => {
	const fake = limited();

	const chat = new Conversation({
		model: fake.model,
		rounds: () => 5,
	});

	const sent = chat.send('dig');
	await until(() => chat.round_limit === 5);
	expect(fake.input().max_rounds).toBe(5);
	expect(chat.phase).toBe('replying');
	chat.continue_turn();
	await sent;
	expect(fake.answers).toEqual([true]);
	expect(chat.round_limit).toBeUndefined();
	expect(chat.messages[1].text).toBe('Working · more');
	chat.dispose();
});

test('stop at the round limit keeps the reply so far', async () => {
	const fake = limited();

	const chat = new Conversation({
		model: fake.model,
		rounds: () => 5,
	});

	const sent = chat.send('dig');
	await until(() => chat.round_limit === 5);
	chat.stop();
	await sent;
	expect(fake.answers).toEqual([false]);
	expect(chat.messages[1].text).toBe('Working\n\n_Stopped._');
	expect(chat.error).toBeUndefined();
	chat.dispose();
});

test('a steering message continues a turn paused at its round limit', async () => {
	const fake = limited();

	const chat = new Conversation({
		model: fake.model,
		rounds: () => 5,
	});

	const sent = chat.send('dig');
	await until(() => chat.round_limit === 5);
	chat.enqueue('keep going, but skip tests', [], 'steer');
	await sent;
	expect(fake.answers).toEqual([true]);
	chat.dispose();
});

test('steering one at a time takes the oldest per tool step; all takes every one', async () => {
	const cases: [QueueMode, string[][]][] = [
		['one-at-a-time', [['a'], ['b'], []]],
		['all', [['a\n\nb'], [], []]],
	];

	for (const [steering, expected] of cases) {
		const steps: string[][] = [];
		let tool_step!: () => void;

		const model: ChatModel = {
			async reply(input) {
				await new Promise<void>((resolve) => (tool_step = resolve));

				for (let i = 0; i < 3; i++)
					steps.push((input.steer?.() ?? []).map((m) => m.text));
			},
		};

		const chat = new Conversation({
			model,
			queue_modes: () => ({ steering, follow_up: 'one-at-a-time' }),
		});

		const sent = chat.send('go');
		chat.enqueue('a', [], 'steer');
		chat.enqueue('b', [], 'steer');
		tool_step();
		await sent;
		expect(steps).toEqual(expected);
		chat.dispose();
	}
});

test('follow-ups all together go out as one message with every image, and stop at a command', async () => {
	const { model, inputs, release } = held();
	const ran: string[] = [];

	const chat = new Conversation({
		model,
		queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
	});

	chat.run_queued_command = async (text) => {
		ran.push(text);
	};

	void chat.send('one');
	chat.enqueue('two', [image]);
	chat.enqueue('three', [image]);
	chat.enqueue('/new', [], 'command');
	chat.enqueue('four');
	release();
	await until(() => inputs.length === 2);
	expect(users(chat)).toEqual(['one', 'two\n\nthree']);
	expect(chat.messages.at(-2)?.images).toEqual([image, image]);
	release();
	await until(() => inputs.length === 3);
	expect(ran).toEqual(['/new']);
	expect(users(chat)).toEqual(['one', 'two\n\nthree', 'four']);
	release();
	chat.dispose();
});

test('a joined follow-up whose send fails goes back as the messages it was', async () => {
	let fail = false;

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				if (fail) throw new Error('offline');
				on_event({ type: 'text', delta: 'ok' });
			},
		},
		queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
	});

	await chat.send('first');
	fail = true;
	chat.queue.add('a');
	chat.queue.add('b');
	chat.resume_queue();
	await until(() => !!chat.error);
	await sleep(20);
	expect(chat.queue.items.map((i) => i.text)).toEqual(['a', 'b']);
	chat.dispose();
});
