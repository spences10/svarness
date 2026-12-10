import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import Review from './review.svelte';

const chat = {
	asked_at: 0,
	approve() {},
	approve_all() {},
	decline() {},
};

test('review labels a write outside the project, and only that one', async () => {
	for (const [change, labelled] of [
		[
			{
				path: '/home/me/notes.txt',
				before: null,
				after: 'x\n',
				status: 'pending' as const,
				outside: true,
			},
			true,
		],
		[
			{
				path: 'src/a.ts',
				before: null,
				after: 'x\n',
				status: 'pending' as const,
			},
			false,
		],
	] as const) {
		const ui = await testRender(Review, {
			width: 90,
			height: 10,
			props: { theme: themes[0], review: { ...chat, change } },
		});

		try {
			const frame = await ui.waitForFrame((s) =>
				s.includes(change.path),
			);

			expect(frame.includes('outside the project')).toBe(labelled);
		} finally {
			await ui.dispose();
		}
	}
});
