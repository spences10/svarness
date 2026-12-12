import { Conversation } from '@svarness/core';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import {
	Team,
	type BranchOutcome,
	type BranchPort,
	type MergeQuestion,
	type TeamOptions,
	type WorkspaceResult,
} from './index.ts';
import { held } from './test/held.ts';

const result: WorkspaceResult = {
	branch: 'agents/a',
	kept: true,
	commits: 2,
	diffstat: ' a.txt | 2 +-',
	base: 'abc',
};

// A port whose publish and merge answer as the test sets them: no pull
// request can be opened unless the test says so.
function port() {
	const calls: string[] = [];

	const answers: Record<'publish' | 'merge', BranchOutcome> = {
		publish: {
			ok: false,
			reason: 'The current branch follows no remote.',
		},
		merge: { ok: true, text: 'Merged agents/a at 1234567.' },
	};

	const branches: BranchPort = {
		async publish(r) {
			calls.push(`publish ${r.branch}`);

			return answers.publish;
		},
		async merge(r) {
			calls.push(`merge ${r.branch}`);

			return answers.merge;
		},
	};

	return { branches, calls, answers };
}

// The user's answer to the merge question, given by the test.
function user() {
	const questions: MergeQuestion[] = [];
	const answer = Promise.withResolvers<boolean>();

	const ask_merge = (question: MergeQuestion) => {
		questions.push(question);

		return answer.promise;
	};

	return { questions, answer, ask_merge };
}

type ReviewOptions = Pick<
	TeamOptions,
	'branches' | 'branch_prompt' | 'ask_merge'
>;

async function working(options: ReviewOptions) {
	const parent = held();

	const lead = held();
	const coordinator = new Conversation({ model: lead.model });

	const team = new Team({
		parent: { model: parent.model },
		coordinator,
		...options,
		open_workspace: async () => ({
			ports: {},
			branch: 'agents/a',
			async close() {
				return result;
			},
		}),
	});

	const agent = await team.open({
		name: 'a',
		task: 't',
		workspace: 'worktree',
	});

	await until(() => parent.turns.length === 1);

	return { team, agent, coordinator, lead, parent };
}

async function stopped(options: ReviewOptions) {
	const run = await working(options);

	run.team.stop('a');
	await run.agent.closed;

	return run;
}

const phase = (team: Team) => team.agent('a')?.branch_state?.phase;

test('a pull request opens without asking only after the idle agent is stopped', async () => {
	const { branches, calls, answers } = port();
	const { questions, ask_merge } = user();

	answers.publish = { ok: true, text: 'https://example.test/pr/1' };

	const { team, agent, parent } = await working({
		branches,
		ask_merge,
	});

	parent.turns[0]!.end();
	await until(() => agent.status === 'idle');
	expect(calls).toEqual([]);
	team.stop('a');
	await until(() => phase(team) === 'published');
	expect(calls).toEqual(['publish agents/a']);
	expect(questions).toEqual([]);
	expect(agent.landed).toBe('https://example.test/pr/1');

	const mail = team.mailbox.messages.at(-1);

	expect(mail).toMatchObject({ from: 'system', to: 'coordinator' });
	expect(mail?.text).toContain(
		'a pull request is open: https://example.test/pr/1',
	);
	team.dispose();
});

test('with no pull request the user is asked once whether to merge, with the agent and the branch', async () => {
	const { branches, calls } = port();
	const { questions, ask_merge } = user();
	const { team } = await stopped({ branches, ask_merge });

	await until(() => phase(team) === 'asking');
	expect(questions).toEqual([
		{
			agent: 'a',
			branch: 'agents/a',
			commits: 2,
			diffstat: ' a.txt | 2 +-',
		},
	]);
	// Nothing is merged before the answer.
	expect(calls).toEqual(['publish agents/a']);
	team.dispose();
});

test('a yes merges and tells the coordinator, from the system', async () => {
	const { branches, calls } = port();
	const { answer, ask_merge } = user();

	const { team, agent, coordinator, lead } = await stopped({
		branches,
		ask_merge,
	});

	await until(() => phase(team) === 'asking');
	answer.resolve(true);
	await until(() => phase(team) === 'merged');

	expect(calls).toEqual(['publish agents/a', 'merge agents/a']);
	expect(agent.landed).toBe('Merged agents/a at 1234567.');

	const mail = team.mailbox.messages.at(-1);

	expect(mail).toMatchObject({
		from: 'system',
		to: 'coordinator',
		kind: 'result',
	});
	expect(mail?.text).toContain('The user merged agents/a');
	expect(mail?.text).toContain('Merged agents/a at 1234567.');
	await until(() => lead.turns.length === 1);
	expect(coordinator.messages[0]?.text).toContain(
		'a result from the system',
	);
	team.dispose();
});

test('a no keeps the branch without merging, and the coordinator is told', async () => {
	const { branches, calls } = port();
	const { answer, ask_merge } = user();
	const { team, agent } = await stopped({ branches, ask_merge });

	await until(() => phase(team) === 'asking');
	answer.resolve(false);
	await until(() => phase(team) === 'kept');

	expect(calls).toEqual(['publish agents/a']);
	expect(agent.landed).toBe('');
	expect(team.mailbox.messages.at(-1)?.text).toBe(
		'agents/a (2 commits by agent a) was kept without merging it. Its changes are not in the checkout.',
	);
	team.dispose();
});

test('a refused merge keeps the branch with the reason, and the coordinator is told', async () => {
	const { branches, answers } = port();
	const { questions, answer, ask_merge } = user();
	const { team, agent } = await stopped({ branches, ask_merge });

	answers.merge = {
		ok: false,
		reason: 'The merge conflicts in a.txt.',
	};
	await until(() => phase(team) === 'asking');
	answer.resolve(true);
	await until(() => phase(team) === 'kept');

	expect(agent.landed).toBe('The merge conflicts in a.txt.');
	expect(team.mailbox.messages.at(-1)).toMatchObject({
		from: 'system',
		to: 'coordinator',
		text: 'agents/a (2 commits by agent a) was not merged: The merge conflicts in a.txt. The branch is kept, and its changes are not in the checkout.',
	});
	// The user is not asked again.
	expect(questions).toHaveLength(1);
	team.dispose();
});

test('with nobody to ask, a branch with no pull request is kept', async () => {
	const { branches, calls } = port();
	const { team, agent } = await stopped({ branches });

	await until(() => phase(team) === 'kept');
	expect(calls).toEqual(['publish agents/a']);
	expect(agent.landed).toBe('');
	expect(team.mailbox.messages.at(-1)?.text).toContain(
		'was kept without merging it',
	);
	team.dispose();
});

test('with the setting off the branch is just kept: no pull request, no question', async () => {
	const { branches, calls } = port();
	const { questions, ask_merge } = user();

	const { team, agent } = await stopped({
		branches,
		ask_merge,
		branch_prompt: () => false,
	});

	expect(agent.result).toEqual(result);
	expect(agent.branch_state).toBeUndefined();
	expect(team.mailbox.messages.at(-1)?.text).toContain('agents/a');
	expect(calls).toEqual([]);
	expect(questions).toEqual([]);
	team.dispose();
});

test('without a branch port nobody is asked', async () => {
	const { questions, ask_merge } = user();
	const { team, agent } = await stopped({ ask_merge });

	expect(agent.branch_state).toBeUndefined();
	expect(questions).toEqual([]);
	team.dispose();
});
