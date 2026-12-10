import { Conversation, type ReviewItem } from '@svarness/core';
import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import ReviewPanel from './review-panel.svelte';

function branch_item(calls: string[], over = {}) {
	return {
		agent: 'scout',
		branch: {
			branch: 'agents/scout',
			commits: 2,
			diffstat: ' a.txt | 2 +-',
			busy: false,
			...over,
		},
		asked_at: 1,
		approve: () => void calls.push('merge'),
		approve_all: () => void calls.push('all'),
		decline: () => void calls.push('not now'),
	} satisfies ReviewItem;
}

const nav = { open() {}, viewed: undefined, review: undefined };
const model = { reply: async () => {} };

test('a branch with no pull request asks whether to merge it, at narrow and wide widths', async () => {
	const calls: string[] = [];
	const chat = new Conversation({ model });

	chat.review_sources = () => [branch_item(calls)];

	for (const width of [44, 100]) {
		const ui = await testRender(ReviewPanel, {
			width,
			height: 14,
			props: { chat, theme: themes[0], agents: nav },
		});

		try {
			const frame = await ui.waitForFrame((s) => s.includes('a.txt'));

			expect(frame).toContain('Merge agents/scout?');
			expect(frame).toContain('2 commits');
			expect(frame).toContain('[Enter Merge]');
			expect(frame).toContain('[Esc Not now]');
			expect(frame).not.toContain('all');
			expect(frame).not.toContain('amended');
			expect(frame).toContain('Agent scout');

			ui.mockInput.pressEnter();
			// There is no "all" for a branch, and nothing to edit.
			await ui.mockInput.typeText('a');
			await ui.mockInput.typeText('e');
			await ui.mockInput.typeText('n');
		} finally {
			await ui.dispose();
		}
	}

	expect(calls).toEqual(['merge', 'not now', 'merge', 'not now']);
});

test('nothing is answered while the merge runs, and a refusal shows', async () => {
	const calls: string[] = [];
	const chat = new Conversation({ model });

	chat.review_sources = () => [
		branch_item(calls, {
			busy: true,
			error: 'The checkout has uncommitted changes to a.txt.',
		}),
	];

	const ui = await testRender(ReviewPanel, {
		width: 80,
		height: 12,
		props: { chat, theme: themes[0], agents: nav },
	});

	try {
		const frame = await ui.waitForFrame((s) => s.includes('Merging'));

		expect(frame).toContain('uncommitted changes to a.txt');
		ui.mockInput.pressEnter();
		await ui.mockInput.typeText('n');
		expect(calls).toEqual([]);
	} finally {
		await ui.dispose();
	}
});

test("in an agent's view the panel asks about that agent's branch", async () => {
	const calls: string[] = [];

	const ui = await testRender(ReviewPanel, {
		width: 80,
		height: 12,
		props: {
			chat: new Conversation({ model }),
			theme: themes[0],
			// SAFETY: the panel reads only these three members of the nav.
			agents: {
				open() {},
				viewed: { name: 'scout' },
				review: branch_item(calls),
			} as never,
		},
	});

	try {
		await ui.waitForFrame((s) => s.includes('Merge agents/scout?'));
		await ui.mockInput.typeText('y');
		expect(calls).toEqual(['merge']);
	} finally {
		await ui.dispose();
	}
});
