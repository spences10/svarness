import { expect, test } from 'vite-plus/test';
import {
	Conversation,
	reviews_of,
	type ChatModel,
	type ReplyInput,
	type WorkspaceWriter,
} from '@svarness/core';
import { until } from '@svarness/test-support';
import { Team } from './index.ts';
import { setTimeout as sleep } from 'node:timers/promises';

// A model whose replies the test finishes by hand.
function held() {
	const turns: { input: ReplyInput; end: () => void }[] = [];

	const model: ChatModel = {
		reply(input) {
			const done = Promise.withResolvers<void>();

			input.signal.addEventListener('abort', () =>
				done.reject(new Error('aborted')),
			);
			input.on_event({ type: 'text', delta: 'ok' });
			turns.push({ input, end: () => done.resolve() });

			return done.promise;
		},
	};

	return { model, turns };
}

const writer: WorkspaceWriter = {
	async resolve(path) {
		return { path, review: false };
	},
	async snapshot() {
		return null;
	},
	async write() {
		return 'applied';
	},
	async remove() {
		return 'applied';
	},
};

// A coordinator in ask mode with two agents whose turns are held.
async function make() {
	const lead = held();
	const chat = new Conversation({ model: lead.model, writer });

	chat.mode = 'ask';

	const team = new Team({
		parent: { model: lead.model, writer },
		mode: () => chat.mode,
		coordinator: chat,
	});

	team.spawn({ name: 'a', task: 'a' });
	team.spawn({ name: 'b', task: 'b' });
	await until(() => lead.turns.length === 2);

	// Agents start in order, so turns[0] is a's.
	const edit = (turn: number, path: string) =>
		lead.turns[turn]!.input.on_change!({ path, contents: 'hi' });

	const finish = () => {
		for (const turn of lead.turns) turn.end();
		team.dispose();
		chat.dispose();
	};

	return { chat, team, edit, finish };
}

test("agents' changes wait in the coordinator's reviews, in the order they arrived, named", async () => {
	const { chat, team, edit, finish } = await make();

	void edit(1, 'b.txt').catch(() => {});
	await until(() => reviews_of(chat).length === 1);
	await sleep(3);
	void edit(0, 'a.txt').catch(() => {});
	await until(() => reviews_of(chat).length === 2);

	expect(
		reviews_of(chat).map((r) => [r.agent, r.change?.path]),
	).toEqual([
		['b', 'b.txt'],
		['a', 'a.txt'],
	]);
	expect(team.agent('a')!.status).toBe('waiting for review');

	reviews_of(chat)[0]!.decline();
	await until(() => reviews_of(chat).length === 1);
	expect(reviews_of(chat)[0]!.agent).toBe('a');
	finish();
});

test("Apply all on an agent's review switches the coordinator, and so the team, to auto", async () => {
	const { chat, edit, finish } = await make();
	const first = edit(0, 'a.txt');

	await until(() => reviews_of(chat).length === 1);
	reviews_of(chat)[0]!.approve_all();
	await first;

	expect(chat.mode).toBe('auto');
	// Later edits of any agent run without review.
	await edit(1, 'b.txt');
	expect(reviews_of(chat)).toEqual([]);
	finish();
});

test("Apply on an agent's review leaves the mode as it is", async () => {
	const { chat, edit, finish } = await make();
	const first = edit(0, 'a.txt');

	await until(() => reviews_of(chat).length === 1);
	reviews_of(chat)[0]!.approve();
	await first;

	expect(chat.mode).toBe('ask');
	expect(reviews_of(chat)).toEqual([]);
	finish();
});

test('a finished team no longer adds reviews to the coordinator', async () => {
	const { chat, edit, finish } = await make();

	void edit(0, 'a.txt').catch(() => {});
	await until(() => reviews_of(chat).length === 1);
	finish();
	expect(reviews_of(chat)).toEqual([]);
});
