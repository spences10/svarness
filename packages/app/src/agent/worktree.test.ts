import { test_team, agent_test as test } from '../test/agents.ts';
import { agent_chat } from './agent.svelte.ts';
import type { ExtensionAgentTeam as Team } from '@svarness/domain/extension-api';
import { agent_options, type TeamOptions } from './ports.ts';
import { memory_writer } from '@svarness/core/testing';
import { until } from '@svarness/test-support';
import { rejects } from 'node:assert/strict';
import { expect } from 'vite-plus/test';
import { test as host_test } from 'vite-plus/test';
import { held } from './test/fixtures.ts';

const kept = {
	branch: 'agents/a',
	kept: true,
	commits: 1,
	diffstat: ' a.txt | 1 +',
};

function checkout() {
	const { branch } = kept;
	const { writer } = memory_writer();
	const closed: string[] = [];

	const opened = {
		ports: { writer },
		branch,
		notes: ['not carried over'],
		intro: 'You work in /trees/a.',
		async close() {
			closed.push(branch);

			return kept;
		},
	};

	return { opened, closed, writer };
}

function make() {
	const parent_model = held();
	const { writer: parent_writer } = memory_writer();
	const own = checkout();
	const asked: string[] = [];

	const team = test_team({
		parent: { model: parent_model.model, writer: parent_writer },
		open_workspace: async (name) => {
			asked.push(name);

			return own.opened;
		},
	});

	return { team, parent_model, parent_writer, asked, ...own };
}

const spec = { name: 'a', task: 't', workspace: 'worktree' } as const;

test('a worktree agent writes only to its own checkout', async () => {
	const { team, asked, parent_model, parent_writer, writer } = make();

	const agent = await team.open(spec);

	expect(asked).toEqual(['a']);
	expect(agent.branch).toBe('agents/a');
	expect(agent.notes).toEqual(['not carried over']);
	expect(agent.task).toBe('t\n\nYou work in /trees/a.');
	await until(() => parent_model.turns.length === 1);
	const { on_change, signal } = parent_model.turns[0]!.input;
	await on_change!({ path: 'a.txt', contents: 'worktree' });
	expect(await writer.snapshot('a.txt', signal)).toBe('worktree');
	expect(await parent_writer.snapshot('a.txt', signal)).toBeNull();
	team.dispose();
});

test('a worktree cannot grant write access the parent lacks', async () => {
	const team = test_team({
		parent: { model: held().model },
		open_workspace: async () => checkout().opened,
	});

	const agent = await team.open(spec);
	expect(agent_chat(agent)!.can_write).toBe(false);
	team.dispose();
});

host_test(
	"a sandbox replaces every port and leaves none of the parent's",
	() => {
		const own = checkout();

		const tools = {
			read: async () => '',
			list: async () => '',
			codemode: async () => '',
		};

		const asked: unknown[] = [];

		const parent = {
			model: held().model,
			writer: memory_writer().writer,
			shell: {
				cwd: '/parent',
				async run() {
					throw new Error('Unexpected parent command');
				},
			},
		};

		const options = agent_options(
			parent,
			{ name: 'a' },
			(agent) => {
				asked.push(agent.tools);

				return parent.model;
			},
			{ ...own.opened.ports, tools, sandbox: true },
		);

		expect(options.writer).toBe(own.writer);
		expect(options.shell).toBeUndefined();
		expect(asked).toEqual([tools]);
		expect(options.extra_tools?.()).toEqual([]);
	},
);

test('stopping an agent closes its worktree once and reports the branch and diffstat', async () => {
	const { team, closed, parent_model } = make();
	const agent = await team.open(spec);

	await until(() => parent_model.turns.length === 1);
	team.stop('a');
	await agent.closed;
	expect(agent.status).toBe('stopped');
	expect(closed).toEqual(['agents/a']);
	expect(agent.result).toMatchObject({ kept: true, commits: 1 });
	expect(system_texts(team)).toEqual([
		"Agent a's changes are on branch agents/a (1 commit):\n a.txt | 1 +",
	]);
	team.dispose();
	await agent.closed;
	expect(closed).toEqual(['agents/a']);
});

test('a worktree is closed when its agent finishes, not while idle', async () => {
	const { team, closed, parent_model } = make();
	const agent = await team.open(spec);

	await until(() => parent_model.turns.length === 1);
	parent_model.turns[0]!.end();
	await until(() => agent.status === 'idle');
	expect(closed).toEqual([]);
	team.finish('a');
	await agent.closed;
	expect(closed).toEqual(['agents/a']);
	expect(agent.result?.diffstat).toContain('a.txt');
	team.dispose();
});

test('aborting agent_spawn while opening closes the checkout without starting the model', async () => {
	const { team, asked, closed, parent_model } = make();
	const [spawn] = team.tools();
	const controller = new AbortController();
	const opening = spawn.run(spec, controller.signal);
	controller.abort();

	expect((await opening).is_error).toBe(true);
	expect(asked).toEqual(['a']);
	expect(closed).toEqual(['agents/a']);
	expect(team.agents).toHaveLength(0);
	expect(parent_model.turns).toHaveLength(0);
	team.dispose();
});

test('a worktree that cannot be opened is refused with its reason', async () => {
	const team = test_team({
		parent: { model: held().model },
		open_workspace: async () => {
			throw new Error('A worktree needs a git repository.');
		},
	});

	await rejects(team.open(spec), { message: /git repository/ });
	expect(team.agents).toEqual([]);
});

test('a team without worktrees refuses them, and spawn stays in the parent checkout', async () => {
	const team = test_team({
		parent: { model: held().model },
	});

	await rejects(team.open(spec), {
		message: /cannot give an agent a worktree/,
	});
	expect(() => team.spawn(spec)).toThrow('open()');
	expect(
		(await team.open({ name: 'b', task: 't' })).branch,
	).toBeUndefined();
	team.stop_all();
	team.dispose();
});

test('a name already used is refused before a worktree is made', async () => {
	const { team, asked } = make();

	team.spawn({ name: 'a', task: 't' });
	await rejects(team.open(spec), { message: /already an agent/ });
	expect(asked).toEqual([]);
	team.stop_all();
	team.dispose();
});

host_test(
	'an agent in its own checkout has no extension tools, the parent has',
	() => {
		const tool = {
			name: 'x',
			description: '',
			parameters: {},
			run: async () => ({ text: '' }),
		};

		const parent = { model: held().model, extra_tools: () => [tool] };

		expect(
			agent_options(parent, { name: 'a' }).extra_tools!(),
		).toHaveLength(1);
		expect(
			agent_options(parent, { name: 'a' }, undefined, {
				writer: memory_writer().writer,
			}).extra_tools!(),
		).toEqual([]);
	},
);

test('agent_spawn offers a worktree only when the team can open one', async () => {
	const { team, asked } = make();
	const [spawn] = team.tools();

	const plain = test_team({
		parent: { model: held().model },
	}).tools()[0]!;

	expect(spawn!.parameters).toHaveProperty('properties.workspace');
	expect(plain.parameters).not.toHaveProperty('properties.workspace');

	const result = await spawn!.run(
		{ name: 'a', task: 't', workspace: 'worktree' },
		new AbortController().signal,
	);

	expect(asked).toEqual(['a']);
	expect(result.text).toContain('on branch agents/a');
	expect(result.text).toContain('not carried over');
	team.stop_all();
	team.dispose();
});

const system_texts = (team: Team) =>
	team.mailbox.messages
		.filter((mail) => mail.from === 'system')
		.map((mail) => mail.text);

test('the coordinator is told when an agent left no changes', async () => {
	const { team, parent_model, opened } = make();

	opened.close = async () => ({
		branch: 'agents/a',
		kept: false,
		commits: 0,
		diffstat: '',
	});
	const agent = await team.open(spec);

	await until(() => parent_model.turns.length === 1);
	team.stop('a');
	await agent.closed;
	expect(system_texts(team)).toEqual([
		'Agent a left no changes; branch agents/a was deleted.',
	]);
	team.dispose();
});

test('a failed hand-back tells the coordinator the sandbox was kept', async () => {
	const { team, parent_model, opened } = make();

	opened.close = async () => {
		throw new Error('Sandbox s is kept. /sandbox clean tries again.');
	};

	const agent = await team.open(spec);

	await until(() => parent_model.turns.length === 1);
	team.stop('a');
	await agent.closed;
	expect(system_texts(team)).toEqual([
		"Agent a's changes did not come back. Sandbox s is kept. /sandbox clean tries again.",
	]);
	team.dispose();
});

function failing(
	close: ReturnType<typeof checkout>['opened']['close'],
	options: Partial<TeamOptions> = {},
) {
	const own = checkout();

	own.opened.close = close;

	return test_team({
		parent: {
			model: {
				async reply() {
					throw new Error('Model request failed');
				},
			},
			writer: memory_writer().writer,
		},
		open_workspace: async () => own.opened,
		...options,
	});
}

const results_of = (team: Team) =>
	team.mailbox.messages
		.filter((mail) => mail.kind === 'result')
		.map((mail) => `${mail.from}: ${mail.text}`);

test('an agent that fails says its changes are on a branch', async () => {
	const team = failing(async () => kept);

	await team.open(spec);
	await until(() => results_of(team).length > 0);
	expect(results_of(team)).toEqual([
		'a: Failed: Model request failed\nIts changes are on branch agents/a (1 commit):\n a.txt | 1 +\nThe branch is kept; nothing is merged. `git diff HEAD...agents/a` shows it.',
	]);
	team.dispose();
});

test('an agent that fails with a surviving sandbox says it is kept', async () => {
	const team = failing(async () => {
		throw new Error(
			'The changes of agent a did not come back, so sandbox s at daytona is kept: no route. /sandbox clean tries again.',
		);
	});

	await team.open(spec);
	await until(() => results_of(team).length > 0);
	expect(results_of(team)).toEqual([
		'a: Failed: Model request failed\nThe changes of agent a did not come back, so sandbox s at daytona is kept: no route. /sandbox clean tries again.',
	]);
	expect(system_texts(team)).toEqual([]);
	expect(() => team.send('a', 'go on')).toThrow(
		'Agent a is failed. The changes of agent a did not come back',
	);
	team.dispose();
});

test('an agent that fails with no changes says there is nothing to recover', async () => {
	const team = failing(async () => ({
		branch: 'agents/a',
		kept: false,
		commits: 0,
		diffstat: '',
	}));

	await team.open(spec);
	await until(() => results_of(team).length > 0);
	expect(results_of(team)).toEqual([
		'a: Failed: Model request failed\nIt made no changes, so there is nothing to recover.',
	]);
	team.dispose();
});

test('an agent without a checkout of its own fails with the reason only', async () => {
	const team = test_team({
		parent: {
			model: {
				async reply() {
					throw new Error('Model request failed');
				},
			},
		},
	});

	team.spawn({ name: 'a', task: 't' });
	await until(() => results_of(team).length > 0);
	expect(results_of(team)).toEqual([
		'a: Failed: Model request failed',
	]);
	team.dispose();
});

test('agent_wait started before the checkout closes returns the failure', async () => {
	const gate = Promise.withResolvers<void>();

	const team = failing(async () => {
		await gate.promise;

		return kept;
	});

	await team.open(spec);

	const waited = team.wait(['a'], 5000, new AbortController().signal);

	await until(() => team.agent('a')?.status === 'failed');
	await new Promise((done) => setTimeout(done, 20));
	gate.resolve();
	const [mail] = await waited;

	expect(mail?.text).toContain('Failed: Model request failed');
	expect(mail?.text).toContain('Its changes are on branch agents/a');
	team.dispose();
});

test('a checkout that never closes does not hide the failure, and the outcome follows once', async () => {
	const gate = Promise.withResolvers<void>();

	const team = failing(
		async () => {
			await gate.promise;

			return kept;
		},
		{ failure_wait_ms: 20 },
	);

	const agent = await team.open(spec);

	await until(() => results_of(team).length === 1);
	expect(results_of(team)).toEqual([
		'a: Failed: Model request failed\nIts changes are still being brought back.',
	]);
	gate.resolve();
	await agent.closed;
	expect(system_texts(team)).toEqual([
		"Agent a's changes are on branch agents/a (1 commit):\n a.txt | 1 +",
	]);
	expect(
		results_of(team).filter((r) => r.startsWith('a:')),
	).toHaveLength(1);
	team.dispose();
});

test('a message to a failed agent after the user merged its branch does not offer the merge', async () => {
	const branches = {
		async publish() {
			return { ok: false as const, reason: 'no remote' };
		},
		async merge() {
			return { ok: true as const, text: 'Merged agents/a.' };
		},
	};

	const answer = Promise.withResolvers<boolean>();

	const team = failing(async () => ({ ...kept, base: 'abc' }), {
		branches,
		ask_merge: () => answer.promise,
	});

	const agent = await team.open(spec);

	await until(() => results_of(team).length === 1);
	expect(results_of(team)[0]).toContain('asked whether to merge');
	expect(() => team.send('a', 'go on')).toThrow(
		'asked whether to merge',
	);
	await until(() => agent.branch_state?.phase === 'asking');
	answer.resolve(true);
	await until(() => agent.branch_state?.phase === 'merged');
	expect(() => team.send('a', 'go on')).toThrow(
		new Error('Agent a is failed.'),
	);
	team.dispose();
});
