import { Conversation, type ReviewItem } from '@svarness/core';
import { themes } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import ReviewPanel from './review-panel.svelte';

function branch_item(calls: string[], over = {}) {
	return {
		agent: 'scout',
		branch: {
			branch: 'agents/scout',
			commits: 2,
			diffstat: ' a.txt | 2 +-',
			diff: 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new\n',
			loading: false,
			busy: false,
			merge: () => void calls.push('merge'),
			keep: () => void calls.push('keep'),
			discard: () => void calls.push('discard'),
			...over,
		},
		asked_at: 1,
		approve() {},
		approve_all() {},
		decline() {},
	} satisfies ReviewItem;
}

const nav = {
	open() {},
	back() {},
	viewed: undefined,
	review: undefined,
};

test('a kept branch shows its diff at narrow and wide widths, and Enter, K and D decide it', async () => {
	const calls: string[] = [];
	const chat = new Conversation({ model: { reply: async () => {} } });

	chat.review_sources = () => [branch_item(calls)];

	for (const width of [44, 100]) {
		const ui = await testRender(ReviewPanel, {
			width,
			height: 14,
			props: { chat, theme: themes[0], agents: nav },
		});

		try {
			const frame = await ui.waitForFrame((s) => s.includes('+ new'));

			expect(frame).toContain('Review branch agents/scout');
			expect(frame).toContain('2 commits');
			expect(frame).toContain('@@ a.txt');
			expect(frame).toContain('- old');
			expect(frame).toContain('Merge');
			expect(frame).toContain('Keep');
			expect(frame).toContain('Discard');
			expect(frame).toContain('Agent scout');

			ui.mockInput.pressEnter();
			await ui.mockInput.typeText('k');
			await ui.mockInput.typeText('d');
		} finally {
			await ui.dispose();
		}
	}

	expect(calls).toEqual([
		'merge',
		'keep',
		'discard',
		'merge',
		'keep',
		'discard',
	]);
});

test('nothing is decided while the diff loads, and a refusal shows', async () => {
	const calls: string[] = [];
	const chat = new Conversation({ model: { reply: async () => {} } });

	chat.review_sources = () => [
		branch_item(calls, {
			loading: true,
			diff: '',
			error: 'The checkout has uncommitted changes to a.txt.',
		}),
	];

	const ui = await testRender(ReviewPanel, {
		width: 80,
		height: 12,
		props: { chat, theme: themes[0], agents: nav },
	});

	try {
		const frame = await ui.waitForFrame((s) => s.includes('Reading'));

		expect(frame).toContain('uncommitted changes to a.txt');
		ui.mockInput.pressEnter();
		await ui.mockInput.typeText('d');
		expect(calls).toEqual([]);
	} finally {
		await ui.dispose();
	}
});

test("in an agent's view the panel shows that agent's branch, and Esc goes back without deciding", async () => {
	const calls: string[] = [];
	const chat = new Conversation({ model: { reply: async () => {} } });
	let backs = 0;

	const ui = await testRender(ReviewPanel, {
		width: 80,
		height: 12,
		props: {
			chat,
			theme: themes[0],
			// SAFETY: the panel reads only these four members of the nav.
			agents: {
				open() {},
				back: () => {
					backs++;
				},
				viewed: { name: 'scout' },
				review: branch_item(calls),
			} as never,
		},
	});

	try {
		await ui.waitForFrame((s) => s.includes('+ new'));
		ui.mockInput.pressEscape();
		// A lone Esc is held back briefly in case it starts a sequence.
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(backs).toBe(1);
		expect(calls).toEqual([]);
	} finally {
		await ui.dispose();
	}
});
