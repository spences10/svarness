import { expect, test } from 'vite-plus/test';
import {
	Conversation,
	type ChatModel,
	type ConversationOptions,
	type Mode,
	type ReplyInput,
	type WorkspaceWriter,
} from '@svarness/core';
import { until } from '@svarness/test-support';
import { Team, type AgentTool } from './index.ts';

// A model whose replies the test finishes by hand.
function held(text = 'ok') {
	const turns: { input: ReplyInput; end: () => void }[] = [];

	const model: ChatModel = {
		reply(input) {
			const done = Promise.withResolvers<void>();

			input.signal.addEventListener('abort', () =>
				done.reject(new Error('aborted')),
			);
			input.on_event({ type: 'text', delta: text });
			turns.push({ input, end: () => done.resolve() });

			return done.promise;
		},
	};

	return { model, turns };
}

const request = { path: 'x.txt', contents: 'hi' };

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

function make(
	options: Partial<ConversationOptions> = {},
	limit?: number,
) {
	const parent_model = held();
	let mode: Mode = 'auto';

	const parent: ConversationOptions = {
		model: parent_model.model,
		writer,
		...options,
	};

	const team = new Team({
		parent,
		mode: () => mode,
		limit: limit === undefined ? undefined : () => limit,
		// The parent's own model unless one is chosen, so tests can drive it.
		model_for: ({ model, thinking }) =>
			model || thinking
				? held(`${model}/${thinking}`).model
				: parent_model.model,
	});

	return {
		team,
		parent_model,
		set_mode: (next: Mode) => (mode = next),
	};
}

test('an agent runs its task, then is idle', async () => {
	const { team, parent_model } = make();
	const agent = team.spawn({ name: 'a', task: 'do it' });

	expect(agent.status).toBe('running');
	await until(() => parent_model.turns.length === 1);
	expect(agent.conversation.messages[0]).toMatchObject({
		role: 'user',
		text: 'do it',
	});
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	expect(agent.conversation.messages.at(-1)!.text).toBe('ok');

	team.send('a', 'more');
	expect(agent.status).toBe('running');
	await until(() => parent_model.turns.length === 2);
	parent_model.turns[1]!.end();
	await until(() => agent.status === 'idle');
	team.dispose();
});

test('agents past the limit queue, and start as others end', async () => {
	const { team, parent_model } = make({}, 2);

	const [a, b, c] = ['a', 'b', 'c'].map((name) =>
		team.spawn({ name, task: name }),
	);

	expect([a!.status, b!.status, c!.status]).toEqual([
		'running',
		'running',
		'queued',
	]);
	expect(team.running).toBe(2);
	parent_model.turns[0]!.end();
	await until(() => c!.status === 'running');
	expect(a!.status).toBe('idle');
	team.stop_all();
	team.dispose();
});

test('the limit defaults to four and follows its source', () => {
	expect(make().team.limit).toBe(4);
	expect(make({}, 0).team.limit).toBe(4);
	expect(make({}, 7).team.limit).toBe(7);
});

test('a queued agent stops without ever starting', () => {
	const { team, parent_model } = make({}, 1);

	team.spawn({ name: 'a', task: 'a' });
	const b = team.spawn({ name: 'b', task: 'b' });

	team.stop('b');
	expect(b.status).toBe('stopped');
	team.stop_all();
	expect(parent_model.turns.length).toBe(1);
	team.dispose();
});

test('stop ends one agent only; stop_all ends the rest', async () => {
	const { team, parent_model } = make();
	const a = team.spawn({ name: 'a', task: 'a' });
	const b = team.spawn({ name: 'b', task: 'b' });

	team.stop('a');
	await until(() => a.status === 'stopped');
	expect(b.status).toBe('running');
	expect(a.conversation.messages.at(-1)!.text).toContain(
		'_Stopped._',
	);
	team.stop_all();
	await until(() => b.status === 'stopped');
	expect(parent_model.turns.length).toBe(2);
	team.dispose();
});

test('a failed turn marks the agent failed with the reason', async () => {
	const team = new Team({
		parent: {
			model: {
				async reply() {
					throw new Error('no credit');
				},
			},
		},
		mode: () => 'auto',
	});

	const agent = team.spawn({ name: 'a', task: 'a' });

	await until(() => agent.status === 'failed');
	expect(agent.error).toBe('no credit');
	team.dispose();
});

test('the current tool shows while a tool runs', async () => {
	const { team, parent_model } = make();
	const agent = team.spawn({ name: 'a', task: 'a' });

	await until(() => parent_model.turns.length === 1);
	parent_model.turns[0]!.input.on_event({
		type: 'tool_start',
		call_id: 'c',
		name: 'read',
	});
	expect(agent.tool).toBe('read');
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	expect(agent.tool).toBeUndefined();
	team.dispose();
});

test('Esc on the coordinator does not stop agents', async () => {
	const { team, parent_model } = make();
	const coordinator = new Conversation({ model: held().model });
	const agent = team.spawn({ name: 'a', task: 'a' });

	void coordinator.send('hi');
	coordinator.stop();
	await until(() => coordinator.phase === 'idle');
	expect(agent.status).toBe('running');
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	team.dispose();
});

test('an agent in ask mode waits for review, and follows the parent mode', async () => {
	const { team, parent_model, set_mode } = make();

	set_mode('ask');
	const agent = team.spawn({ name: 'a', task: 'a' });

	await until(() => parent_model.turns.length === 1);
	const edit = () => parent_model.turns[0]!.input.on_change!(request);
	const first = edit();

	await until(() => agent.status === 'waiting for review');
	// Approving all cannot loosen the parent's mode for the agent.
	agent.conversation.approve_all();
	await first;
	edit().catch(() => {});
	await until(() => agent.status === 'waiting for review');
	agent.conversation.decline();
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	team.dispose();
});

test('the mode is read at each change, so the parent can tighten it later', async () => {
	const { team, parent_model, set_mode } = make();
	const agent = team.spawn({ name: 'a', task: 'a' });

	await until(() => parent_model.turns.length === 1);
	set_mode('ask');
	parent_model.turns[0]!.input.on_change!(request).catch(() => {});
	await until(() => agent.status === 'waiting for review');
	team.stop_all();
	await until(() => agent.status === 'stopped');
	team.dispose();
});

test('an agent gets the parent tools it is given, never more', () => {
	const { team } = make({
		shell: {
			cwd: '.',
			allowlisted: () => false,
			run: async () => ({
				exit_code: 0,
				timed_out: false,
				output: '',
				omitted: 0,
			}),
		},
	});

	const all = team.spawn({ name: 'every', task: 'x' });
	const read_only = team.spawn({ name: 'ro', task: 'x', tools: [] });

	const shell_only = team.spawn({
		name: 'sh',
		task: 'x',
		tools: ['shell'],
	});

	expect([
		all.conversation.can_write,
		all.conversation.can_run,
	]).toEqual([true, true]);
	expect([
		read_only.conversation.can_write,
		read_only.conversation.can_run,
	]).toEqual([false, false]);
	expect([
		shell_only.conversation.can_write,
		shell_only.conversation.can_run,
	]).toEqual([false, true]);
	team.dispose();
});

test('a chosen model and level build the agent its own model', async () => {
	const { team, parent_model } = make();

	const agent = team.spawn({
		name: 'a',
		task: 'x',
		model: 'big',
		thinking: 'high',
	});

	expect([agent.model, agent.thinking]).toEqual(['big', 'high']);
	await until(
		() => agent.conversation.messages.at(-1)?.text === 'big/high',
	);
	expect(parent_model.turns.length).toBe(0);
	team.dispose();
});

test('choosing a model needs a way to open one', () => {
	const team = new Team({
		parent: { model: held().model },
		mode: () => 'auto',
	});

	expect(() =>
		team.spawn({ name: 'a', task: 'x', model: 'big' }),
	).toThrow('cannot choose');
	team.dispose();
});

test('names are unique and tasks are not empty', () => {
	const { team } = make();

	team.spawn({ name: 'a', task: 'x' });
	expect(() => team.spawn({ name: 'a', task: 'y' })).toThrow(
		'already',
	);
	expect(() => team.spawn({ name: ' ', task: 'y' })).toThrow('name');
	expect(() => team.spawn({ name: 'b', task: ' ' })).toThrow('task');
	// SAFETY: the test passes a tool name no type allows, to see it refused.
	expect(() =>
		team.spawn({
			name: 'c',
			task: 'y',
			tools: ['nope' as AgentTool],
		}),
	).toThrow('Unknown');
	expect(team.agents.map((agent) => agent.name)).toEqual(['a']);
	team.dispose();
});

test('dispose stops every agent and refuses new ones', async () => {
	const { team } = make();
	const agent = team.spawn({ name: 'a', task: 'x' });

	team.dispose();
	expect(agent.status).toBe('stopped');
	expect(() => team.spawn({ name: 'b', task: 'x' })).toThrow(
		'shut down',
	);
});

test('finish marks an agent done and starts a queued one', async () => {
	const { team, parent_model } = make({}, 1);
	const a = team.spawn({ name: 'a', task: 'a' });
	const b = team.spawn({ name: 'b', task: 'b' });

	await until(() => parent_model.turns.length === 1);
	parent_model.turns[0]!.end();
	await until(() => a.status === 'idle');
	await until(() => b.status === 'running');
	team.finish('a');
	expect(a.status).toBe('done');
	team.dispose();
});

test('finished agents leave the panel at the next user message', async () => {
	const { team, parent_model } = make();
	const idle = team.spawn({ name: 'idle', task: 'a' });
	const stopped = team.spawn({ name: 'stopped', task: 'b' });

	await until(() => parent_model.turns.length === 2);
	parent_model.turns[0]!.end();
	await until(() => idle.status === 'idle');
	team.stop('stopped');
	await until(() => stopped.status === 'stopped');
	expect(team.listed.map((a) => a.name)).toEqual(['idle', 'stopped']);

	team.user_sent();
	expect(team.listed.map((a) => a.name)).toEqual(['idle']);
	expect(stopped.dismissed).toBe(true);
	team.dispose();
});

test('on_turn_end is called with the agent when each of its turns ends', async () => {
	const model = held();
	const ended: string[] = [];

	const team = new Team({
		parent: { model: model.model },
		mode: () => 'auto',
		on_turn_end: (agent) =>
			ended.push(`${agent.name}:${agent.status}`),
	});

	team.spawn({ name: 'a', task: 'one' });
	await until(() => model.turns.length === 1);
	model.turns[0]!.end();
	await until(() => ended.length === 1);
	expect(ended).toEqual(['a:idle']);
	team.dispose();
});
