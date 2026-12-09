import {
	Conversation,
	reviews_of,
	type ChatModel,
} from '@svarness/core';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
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

// A port whose merge and discard answer as the test sets them.
function port() {
	const calls: string[] = [];

	const answers: Record<'merge' | 'discard', BranchOutcome> = {
		merge: { ok: true, text: 'Merged agents/a at 1234567.' },
		discard: { ok: true, text: 'Deleted agents/a.' },
	};

	const branches: BranchPort = {
		async diff(r) {
			calls.push(`diff ${r.branch} ${r.base}`);

			return 'diff --git a/a.txt b/a.txt\n';
		},
		async merge(r) {
			calls.push(`merge ${r.branch}`);

			return answers.merge;
		},
		async discard(r) {
			calls.push(`discard ${r.branch}`);

			return answers.discard;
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

test('a kept branch waits for review with its diff, labelled with the agent', async () => {
	const { branches, calls } = port();
	const { team, coordinator } = await finished(branches);

	await until(
		() => team.branch_review('a')?.branch?.loading === false,
	);
	const [item] = reviews_of(coordinator);

	expect(item?.agent).toBe('a');
	expect(item?.branch).toMatchObject({
		branch: 'agents/a',
		commits: 2,
		diff: 'diff --git a/a.txt b/a.txt\n',
		busy: false,
	});
	expect(calls).toEqual(['diff agents/a abc']);
	team.dispose();
});

test('merging tells the coordinator, from the system, and ends the review', async () => {
	const { branches, calls } = port();
	const { team, coordinator, lead } = await finished(branches);

	await until(
		() => team.branch_review('a')?.branch?.loading === false,
	);
	await team.decide('a', 'merge');

	expect(calls).toContain('merge agents/a');
	expect(team.branch_review('a')).toBeUndefined();
	expect(reviews_of(coordinator)).toEqual([]);
	expect(team.agent('a')?.branch_state?.phase).toBe('merged');

	const mail = team.mailbox.messages.at(-1);

	expect(mail).toMatchObject({
		from: 'system',
		to: 'coordinator',
		kind: 'result',
	});
	expect(mail?.text).toContain('merged it into their checkout');
	expect(mail?.text).toContain('Merged agents/a at 1234567.');
	await until(() => lead.turns.length === 1);
	expect(coordinator.messages[0]?.text).toContain(
		'a result from the system',
	);
	team.dispose();
});

test('a refused merge leaves the review open with the reason and tells nobody', async () => {
	const { branches, answers } = port();
	const { team } = await finished(branches);

	await until(
		() => team.branch_review('a')?.branch?.loading === false,
	);
	const before = team.mailbox.messages.length;

	answers.merge = {
		ok: false,
		reason: 'The merge conflicts in a.txt.',
	};
	await team.decide('a', 'merge');

	expect(team.branch_review('a')?.branch).toMatchObject({
		error: 'The merge conflicts in a.txt.',
		busy: false,
	});
	expect(team.mailbox.messages).toHaveLength(before);

	// The user can keep it instead.
	await team.decide('a', 'keep');
	expect(team.mailbox.messages.at(-1)?.text).toContain(
		'kept the branch without merging it',
	);
	team.dispose();
});

test('keeping and discarding are told too, and a branch is decided once', async () => {
	const { branches, calls } = port();
	const { team } = await finished(branches);

	await until(
		() => team.branch_review('a')?.branch?.loading === false,
	);
	await team.decide('a', 'discard');
	expect(calls).toContain('discard agents/a');
	expect(team.mailbox.messages.at(-1)?.text).toContain(
		'discarded it. Deleted agents/a.',
	);
	await rejects(team.decide('a', 'merge'), {
		message: /No branch of a is ready/,
	});
	team.dispose();
});

test('the review items act through the same decision', async () => {
	const { branches, calls } = port();
	const { team } = await finished(branches);

	await until(
		() => team.branch_review('a')?.branch?.loading === false,
	);
	team.branch_review('a')?.branch?.merge();
	await until(
		() => team.agent('a')?.branch_state?.phase === 'merged',
	);
	expect(calls).toContain('merge agents/a');
	team.dispose();
});

test('a silent branch stays available in its agent view, without merging or discarding', async () => {
	const { branches, calls } = port();

	const { team, coordinator, agent } = await finished(
		branches,
		() => false,
	);

	await until(
		() => team.branch_review('a')?.branch?.loading === false,
	);
	expect(reviews_of(coordinator)).toEqual([]);
	expect(agent.result).toEqual(result);
	expect(team.branch_review('a')?.branch?.diff).toContain('a.txt');
	expect(team.mailbox.messages.at(-1)?.text).toContain('agents/a');
	expect(calls).toEqual(['diff agents/a abc']);
	team.dispose();
});

test('without a branch port there is no review', async () => {
	const { team } = await finished(undefined);

	expect(team.branch_review('a')).toBeUndefined();
	team.dispose();
});
