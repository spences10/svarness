import { rejects } from 'node:assert/strict';
import { expect, test } from 'vite-plus/test';
import type {
	ChatModel,
	ConversationOptions,
	WorkspaceWriter,
} from '@svarness/core';
import { until } from '@svarness/test-support';
import {
	agent_options,
	coordinator_tools,
	Team,
	type TeamOptions,
} from './index.ts';

// A model whose replies the test finishes by hand.
function held() {
	const turns: { end: () => void }[] = [];

	const model: ChatModel = {
		reply(input) {
			const done = Promise.withResolvers<void>();

			input.signal.addEventListener('abort', () =>
				done.reject(new Error('aborted')),
			);
			turns.push({ end: () => done.resolve() });

			return done.promise;
		},
	};

	return { model, turns };
}

function writer_of(): WorkspaceWriter {
	return {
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
}

// An agent's own checkout whose close the test watches.
function checkout(branch = 'agents/a') {
	const writer = writer_of();
	const closed: string[] = [];

	const opened = {
		ports: { writer },
		branch,
		notes: ['not carried over'],
		intro: 'You work in /trees/a.',
		async close() {
			closed.push(branch);

			return {
				branch,
				kept: true,
				commits: 1,
				diffstat: ' a.txt | 1 +',
			};
		},
	};

	return { opened, closed, writer };
}

function make(parent_ports: Partial<ConversationOptions> = {}) {
	const parent_model = held();
	const own = checkout();
	const asked: string[] = [];

	const team = new Team({
		parent: {
			model: parent_model.model,
			writer: writer_of(),
			...parent_ports,
		},
		mode: () => 'auto',
		open_workspace: async (name) => {
			asked.push(name);

			return own.opened;
		},
	});

	return { team, parent_model, asked, ...own };
}

const spec = { name: 'a', task: 't', workspace: 'worktree' } as const;

test('an agent in a worktree uses the ports of its checkout', async () => {
	const { team, asked } = make();
	const agent = await team.open(spec);

	expect(asked).toEqual(['a']);
	expect(agent.branch).toBe('agents/a');
	expect(agent.notes).toEqual(['not carried over']);
	// Where it works is said after its task.
	expect(agent.task).toBe('t\n\nYou work in /trees/a.');
	team.stop_all();
	team.dispose();
});

test('the checkout replaces the writer, and only for what the parent has', () => {
	const own = checkout();
	const parent = { model: held().model, writer: writer_of() };

	const options = agent_options(
		parent,
		() => 'auto',
		{ name: 'a' },
		undefined,
		own.opened.ports,
	);

	expect(options.writer).toBe(own.writer);

	const read_only = agent_options(
		{ model: parent.model },
		() => 'auto',
		{ name: 'a' },
		undefined,
		own.opened.ports,
	);

	expect(read_only.writer).toBeUndefined();
});

test("a sandbox replaces every port, leaves none of the parent's, and turns review off", () => {
	const own = checkout();

	const tools = {
		read: async () => '',
		list: async () => '',
		codemode: async () => '',
	};

	const asked: unknown[] = [];

	const parent = {
		model: held().model,
		writer: writer_of(),
		checker: async () => ({ command: '', exitCode: 0, output: '' }),
		rules: () => ({
			outside_writes: true,
			commands: 'always' as const,
		}),
	};

	const options = agent_options(
		parent,
		() => 'ask',
		{ name: 'a' },
		(agent) => {
			asked.push(agent.tools);

			return parent.model;
		},
		{ ...own.opened.ports, tools, sandbox: true },
	);

	expect(options.writer).toBe(own.writer);
	// The sandbox gave no checker: the parent's would run on this machine.
	expect(options.checker).toBeUndefined();
	expect(options.rules?.()).toEqual({
		outside_writes: true,
		commands: 'always',
		sandbox: true,
	});
	expect(asked).toEqual([tools]);
	expect(options.mode_source?.()).toBe('auto');
	expect(options.extra_tools?.()).toEqual([]);
});

test('a worktree is closed once its stopped agent has ended its turn', async () => {
	const { team, closed, parent_model } = make();
	const agent = await team.open(spec);

	await until(() => parent_model.turns.length === 1);
	team.stop('a');
	await agent.closed;
	expect(agent.status).toBe('stopped');
	expect(closed).toEqual(['agents/a']);
	expect(agent.result).toMatchObject({ kept: true, commits: 1 });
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

test('a worktree that cannot be opened is refused with its reason', async () => {
	const team = new Team({
		parent: { model: held().model },
		mode: () => 'auto',
		open_workspace: async () => {
			throw new Error('A worktree needs a git repository.');
		},
	});

	await rejects(team.open(spec), { message: /git repository/ });
	expect(team.agents).toEqual([]);
});

test('a team without worktrees refuses them, and spawn stays in the parent checkout', async () => {
	const team = new Team({
		parent: { model: held().model },
		mode: () => 'auto',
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

test('an agent in its own checkout has no extension tools, the parent has', () => {
	const tool = {
		name: 'x',
		description: '',
		parameters: {},
		run: async () => ({ text: '' }),
	};

	const parent = { model: held().model, extra_tools: () => [tool] };

	expect(
		agent_options(parent, () => 'auto', { name: 'a' }).extra_tools!(),
	).toHaveLength(1);
	expect(
		agent_options(parent, () => 'auto', { name: 'a' }, undefined, {
			writer: writer_of(),
		}).extra_tools!(),
	).toEqual([]);
});

test('agent_spawn offers a worktree only when the team can open one', async () => {
	const { team, asked } = make();
	const [spawn] = coordinator_tools(team);

	const plain = coordinator_tools(
		new Team({ parent: { model: held().model }, mode: () => 'auto' }),
	)[0]!;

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

test('the coordinator is told the branch and diffstat when an agent closes', async () => {
	const { team, parent_model } = make();
	const agent = await team.open(spec);

	await until(() => parent_model.turns.length === 1);
	team.stop('a');
	await agent.closed;
	expect(system_texts(team)).toEqual([
		"Agent a's changes are on branch agents/a (1 commit):\n a.txt | 1 +",
	]);
	team.dispose();
});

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

// A team whose agent's model fails at once, in a checkout `close` settles.
function failing(
	close: ReturnType<typeof checkout>['opened']['close'],
	options: Partial<TeamOptions> = {},
) {
	const own = checkout();

	own.opened.close = close;

	return new Team({
		parent: {
			model: {
				async reply() {
					throw new Error('Model request failed');
				},
			},
			writer: writer_of(),
		},
		mode: () => 'auto',
		open_workspace: async () => own.opened,
		...options,
	});
}

const results_of = (team: Team) =>
	team.mailbox.messages
		.filter((mail) => mail.kind === 'result')
		.map((mail) => `${mail.from}: ${mail.text}`);

test('an agent that fails says its changes are on a branch', async () => {
	const team = failing(async () => ({
		branch: 'agents/a',
		kept: true,
		commits: 1,
		diffstat: ' a.txt | 1 +',
	}));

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
	const team = new Team({
		parent: {
			model: {
				async reply() {
					throw new Error('Model request failed');
				},
			},
		},
		mode: () => 'auto',
	});

	team.spawn({ name: 'a', task: 't' });
	await until(() => results_of(team).length > 0);
	expect(results_of(team)).toEqual([
		'a: Failed: Model request failed',
	]);
	team.dispose();
});

const kept = {
	branch: 'agents/a',
	kept: true,
	commits: 1,
	diffstat: ' a.txt | 1 +',
};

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

test('a message to a failed agent after the user merged its branch does not offer the review', async () => {
	const branches = {
		async diff() {
			return 'diff';
		},
		async merge() {
			return { ok: true as const, text: 'Merged agents/a.' };
		},
		async discard() {
			return { ok: true as const, text: 'Deleted agents/a.' };
		},
	};

	const team = failing(async () => ({ ...kept, base: 'abc' }), {
		branches,
	});

	const agent = await team.open(spec);

	await until(() => results_of(team).length === 1);
	expect(results_of(team)[0]).toContain(
		'The user can Merge, Keep or Discard',
	);
	expect(() => team.send('a', 'go on')).toThrow(
		'Merge, Keep or Discard',
	);
	await until(() => agent.branch_state?.phase === 'ready');
	await team.decide('a', 'merge');
	expect(agent.branch_state?.phase).toBe('merged');
	expect(() => team.send('a', 'go on')).toThrow(
		new Error('Agent a is failed.'),
	);
	team.dispose();
});
