import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { create_demo } from '../demo/index.ts';
import { Feedback } from '../feedback.svelte.ts';
import { rewind_flow } from './rewind-flow.ts';

test('a branch with no session storage reports why and restores nothing', async () => {
	const demo = await create_demo();
	const feedback = new Feedback();
	feedback.notice = 'old';
	let restored = false;

	await rewind_flow({
		chat: new Conversation({ model: demo.model }),
		services: undefined,
		feedback,
		turn_index: 0,
		action: 'branch',
		alive: () => true,
		restore: () => (restored = true),
	});
	expect(feedback.error).toBe('Session storage unavailable.');
	expect(feedback.busy).toBe('');
	expect(restored).toBe(false);
});
