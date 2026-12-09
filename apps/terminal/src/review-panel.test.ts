import { Conversation, type ReviewItem } from '@svarness/core';
import { themes } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import ReviewPanel from './review-panel.svelte';

const item = (agent: string, command: string, asked_at: number) =>
	({
		agent,
		run: { command, cwd: '/work', status: 'pending', output: '' },
		asked_at,
		approve() {},
		approve_all() {},
		decline() {},
	}) satisfies ReviewItem;

test('the review panel names the agent a command waits for, and how many wait behind it', async () => {
	const chat = new Conversation({ model: { reply: async () => {} } });

	chat.review_sources = () => [
		item('mapper', 'ls', 2),
		item('scout', 'pnpm test', 1),
	];

	const opened: string[] = [];

	for (const width of [50, 100]) {
		const ui = await testRender(ReviewPanel, {
			width,
			height: 10,
			props: {
				chat,
				theme: themes[0],
				agents: {
					open: (name: string) => void opened.push(name),
					back() {},
					viewed: undefined,
					review: undefined,
				},
			},
		});

		try {
			const frame = await ui.waitForFrame((s) =>
				s.includes('pnpm test'),
			);

			expect(frame).toContain('Agent scout · 1 more waiting');
			expect(frame).toContain('Enter Run');
			expect(frame).not.toContain('Agent mapper');

			await ui.mockInput.typeText('o');
			expect(opened.at(-1)).toBe('scout');
		} finally {
			await ui.dispose();
		}
	}
});
