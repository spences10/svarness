import { test_team, agent_test as test } from '../test/agents.ts';
import { agent_chat } from './agent.svelte.ts';
import type { AgentTool } from '@svarness/domain/extension-api';
import type { ConversationOptions } from '@svarness/core';
import { memory_writer } from '@svarness/core/testing';
import { until } from '@svarness/test-support';
import { expect } from 'vite-plus/test';
import { held } from './test/fixtures.ts';

function make(
	options: Pick<ConversationOptions, 'shell'> = {},
	limit?: number,
) {
	const parent_model = held('ok');
	const { writer } = memory_writer();

	const team = test_team({
		parent: { model: parent_model.model, ...options, writer },
		limit: limit === undefined ? undefined : () => limit,
		model_for: ({ model, thinking }) =>
			model || thinking
				? held(`${model}/${thinking}`).model
				: parent_model.model,
	});

	return { team, parent_model, writer };
}

test('an agent runs its task, then is idle', async () => {
	const { team, parent_model } = make();
	const agent = team.spawn({ name: 'a', task: 'do it' });

	expect(agent.status).toBe('running');
	await until(() => parent_model.turns.length === 1);
	expect(agent_chat(agent)!.messages[0]).toMatchObject({
		role: 'user',
		text: 'do it',
	});
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	expect(agent_chat(agent)!.messages.at(-1)!.text).toBe('ok');

	const mail = team.send('a', 'more');
	expect(agent.status).toBe('running');
	await until(() => parent_model.turns.length === 2);
	parent_model.turns[1]!.end();
	await until(() => agent.status === 'idle');
	expect(team.mailbox.get(mail.id)).toMatchObject({
		from: 'coordinator',
		text: 'more',
		deliveries: [{ recipient: 'a', outcome: 'steer' }],
	});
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
	team.send('c', 'follow up');
	team.post('b', { kind: 'message', to: 'c', text: 'handoff' });
	expect(agent_chat(c!)!.messages).toHaveLength(0);
	parent_model.turns[0]!.end();
	await until(() => c!.status === 'running');
	const prompt = agent_chat(c!)!.messages[0]!.text;
	expect(prompt).toMatch(/^c\n\nfollow up\n\n\[Team message/);
	expect(prompt).toContain('handoff');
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
	expect(agent_chat(a)!.messages.at(-1)!.text).toContain(
		'_Stopped._',
	);
	team.stop_all();
	await until(() => b.status === 'stopped');
	expect(parent_model.turns.length).toBe(2);
	team.dispose();
});

test('a failed turn marks the agent failed with the reason', async () => {
	const team = test_team({
		parent: {
			model: {
				async reply() {
					throw new Error('no credit');
				},
			},
		},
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

test("an agent's change applies at once", async () => {
	const { team, parent_model, writer } = make();
	const agent = team.spawn({ name: 'a', task: 'a' });

	await until(() => parent_model.turns.length === 1);
	const { on_change, signal } = parent_model.turns[0]!.input;
	await on_change!({ path: 'x.txt', contents: 'hi' });
	expect(await writer.snapshot('x.txt', signal)).toBe('hi');
	expect(agent.status).toBe('running');
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	team.dispose();
});

test('an agent gets the parent tools it is given, never more', () => {
	const { team } = make({
		shell: {
			cwd: '.',
			run: async () => ({
				exit_code: 0,
				timed_out: false,
				output: '',
				omitted: 0,
			}),
		},
	});

	const all = team.spawn({ name: 'every', task: 'x' });

	const read_only = team.spawn({
		name: 'ro',
		task: 'x',
		tools: [],
	});

	const shell_only = team.spawn({
		name: 'sh',
		task: 'x',
		tools: ['shell'],
	});

	expect([
		agent_chat(all)!.can_write,
		agent_chat(all)!.can_run,
	]).toEqual([true, true]);
	expect([
		agent_chat(read_only)!.can_write,
		agent_chat(read_only)!.can_run,
	]).toEqual([false, false]);
	expect([
		agent_chat(shell_only)!.can_write,
		agent_chat(shell_only)!.can_run,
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
		() => agent_chat(agent)!.messages.at(-1)?.text === 'big/high',
	);
	expect(parent_model.turns.length).toBe(0);
	team.dispose();
});

test('choosing a model needs a way to open one', () => {
	const team = test_team({
		parent: { model: held().model },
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
	expect(() =>
		team.spawn({
			name: 'c',
			task: 'y',
			// SAFETY: agent_options rejects this unknown tool before the team adds the agent.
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

	const team = test_team({
		parent: { model: model.model },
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
