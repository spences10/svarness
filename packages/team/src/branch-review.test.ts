import {
	Conversation,
	reviews_of,
	type ChatModel,
} from '@svarness/core';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import {
	Team,
	type BranchOutcome,
	type BranchPort,
	type WorkspaceResult,
} from './index.ts';

// A model whose replies the test ends by hand.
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

const result: WorkspaceResult = {
	branch: 'agents/a',
	kept: true,
	commits: 2,
	diffstat: ' a.txt | 2 +-',
	base: 'abc',
};

// A port whose publish and merge answer as the test sets them. With no
// pull request to open, the user is asked.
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

// A team whose one worktree agent finished and left `result`.
async function finished(
	branches: BranchPort | undefined,
	branch_prompt?: () => boolean,
) {
	const parent = held();

	const lead = held();
	const coordinator = new Conversation({ model: lead.model });

	const team = new Team({
		parent: { model: parent.model },
		mode: () => 'auto',
		coordinator,
		branches,
		branch_prompt,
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
	team.finish('a');
	await agent.closed;

	return { team, agent, coordinator, lead };
}

const asked = (team: Team) => () =>
	team.agent('a')?.branch_state?.phase === 'ready';

test('a pull request is opened when one can be, and nobody is asked', async () => {
	const { branches, calls, answers } = port();

	answers.publish = { ok: true, text: 'https://example.test/pr/1' };
	const { team, coordinator, agent } = await finished(branches);

	await until(() => agent.branch_state?.phase === 'published');
	expect(calls).toEqual(['publish agents/a']);
	expect(reviews_of(coordinator)).toEqual([]);
	expect(agent.landed).toBe('https://example.test/pr/1');

	const mail = team.mailbox.messages.at(-1);

	expect(mail).toMatchObject({ from: 'system', to: 'coordinator' });
	expect(mail?.text).toContain(
		'a pull request is open: https://example.test/pr/1',
	);
	team.dispose();
});

test('with no pull request the user is asked whether to merge, labelled with the agent', async () => {
	const { branches } = port();
	const { team, coordinator } = await finished(branches);

	await until(asked(team));
	const [item] = reviews_of(coordinator);

	expect(item?.agent).toBe('a');
	expect(item?.branch).toEqual({
		branch: 'agents/a',
		commits: 2,
		diffstat: ' a.txt | 2 +-',
		busy: false,
		error: undefined,
	});
	team.dispose();
});

test('merging tells the coordinator, from the system, and ends the question', async () => {
	const { branches, calls } = port();
	const { team, coordinator, lead } = await finished(branches);

	await until(asked(team));
	reviews_of(coordinator)[0]?.approve();
	await until(
		() => team.agent('a')?.branch_state?.phase === 'merged',
	);

	expect(calls).toContain('merge agents/a');
	expect(reviews_of(coordinator)).toEqual([]);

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

test('a refused merge leaves the question open with the reason and tells nobody', async () => {
	const { branches, answers } = port();
	const { team } = await finished(branches);

	await until(asked(team));
	const before = team.mailbox.messages.length;

	answers.merge = {
		ok: false,
		reason: 'The merge conflicts in a.txt.',
	};
	team.branch_review('a')?.approve();
	await until(() => !!team.branch_review('a')?.branch?.error);

	expect(team.branch_review('a')?.branch).toMatchObject({
		error: 'The merge conflicts in a.txt.',
		busy: false,
	});
	expect(team.mailbox.messages).toHaveLength(before);

	// The user can leave it instead, and is asked once.
	team.branch_review('a')?.decline();
	expect(team.mailbox.messages.at(-1)?.text).toContain(
		'without merging it',
	);
	expect(team.branch_review('a')).toBeUndefined();
	team.dispose();
});

test('with the setting off the branch is just kept: no pull request, no question', async () => {
	const { branches, calls } = port();

	const { team, coordinator, agent } = await finished(
		branches,
		() => false,
	);

	expect(reviews_of(coordinator)).toEqual([]);
	expect(agent.result).toEqual(result);
	expect(team.branch_review('a')).toBeUndefined();
	expect(team.mailbox.messages.at(-1)?.text).toContain('agents/a');
	expect(calls).toEqual([]);
	team.dispose();
});

test('without a branch port nobody is asked', async () => {
	const { team } = await finished(undefined);

	expect(team.branch_review('a')).toBeUndefined();
	team.dispose();
});
