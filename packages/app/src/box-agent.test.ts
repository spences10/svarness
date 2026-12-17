import { rejects } from 'node:assert/strict';
import type { AgentContext } from '@svarness/model';
import { expect, test } from 'vite-plus/test';
import { agent_sandboxes, context_at } from './box-agent.ts';

const context = (): AgentContext => ({
	files: [],
	skills: [],
	warnings: [],
	cwd: '/home/me/app',
	home: '/home/me',
});

test("a sandboxed agent's context has the paths of the box", () => {
	const boxed = context_at(context, {
		repo: '/home/me/app',
		root: '/work',
		user_folder: '.svarness-user',
	});

	expect(boxed().cwd).toBe('/work');
});

test('no sandbox provider is offered without the extension', async () => {
	const places = agent_sandboxes(
		() => undefined,
		{ sandbox_user_files: 'off' },
		context,
	);

	expect(places.providers()).toEqual([]);
	expect(places.text()).toBe('');
	await rejects(
		places.open('missing', 'bo'),
		/No sandbox provider missing is ready/,
	);
});
