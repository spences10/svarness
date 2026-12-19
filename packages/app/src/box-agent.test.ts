import { rejects } from 'node:assert/strict';
import type { SandboxManager } from '@svarness/domain/extension-sandbox';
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

const place = {
	repo: '/home/me/app',
	root: '/work',
	user_folder: '.svarness-user',
};

test("a sandboxed agent's context has the paths of the box", () => {
	const boxed = context_at(context, place);

	expect(boxed().cwd).toBe('/work');
});

test('only a manager that opts in receives the host file plan', async () => {
	const path = '/home/me/.agents/AGENTS.md';
	const plans: (string | undefined)[] = [];

	const manager: SandboxManager = {
		workspaces: {
			providers: () => ['local'],
			text: () => 'Local',
			async open(_provider, _name, files) {
				plans.push(files?.(place)[0].from);
				throw new Error('Offline');
			},
		},
		time_of: () => undefined,
	};

	const places = agent_sandboxes(
		() => manager,
		() => ({ ...context(), files: [{ path, content: '' }] }),
	);

	const open = () => rejects(places.open('local', 'bo'), /Offline/);
	await open();
	let enabled = false;
	manager.user_files = () => enabled;
	await open();
	enabled = true;
	await open();
	expect(plans).toEqual([undefined, undefined, path]);
});

test('no sandbox provider is offered without the extension', async () => {
	const places = agent_sandboxes(() => undefined, context);

	expect(places.providers()).toEqual([]);
	expect(places.text()).toBe('');
	await rejects(
		places.open('missing', 'bo'),
		/No sandbox provider missing is ready/,
	);
});
