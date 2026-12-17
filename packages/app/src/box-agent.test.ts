import type { AgentContext } from '@svarness/model';
import { expect, test } from 'vite-plus/test';
import { context_at } from './box-agent.ts';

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
