import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { run_command } from './commands.ts';
import type { AppServices } from '../services.ts';
import { Settings } from '../settings/settings.svelte.ts';

const used: Pick<AppServices, 'list_sessions' | 'current_session'> = {
	list_sessions: () => [
		{
			id: 'a',
			title: 'Earlier thread',
			updated: 1,
			parent_id: null,
			parent_turn: null,
		},
	],
	current_session: () => 'b',
};

// SAFETY: /history and /resume read only list_sessions and current_session.
const services = used as AppServices;

const chat = new Conversation({
	model: { async reply() {} },
});

test('/resume opens the same session list as /history', async () => {
	const run = (text: string) =>
		run_command(text, chat, new Settings(), services);

	const history = await run('/history');
	expect(history.kind).toBe('history');
	expect(await run('/resume')).toEqual(history);
});
