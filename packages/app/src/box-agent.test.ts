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

test('only an active opt-in supplies the host file plan, including for legacy managers', async () => {
	const path = '/home/me/.agents/AGENTS.md';
	const plans: (string | undefined)[] = [];
	let saved: string | undefined;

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
		{
			legacy_setting: (key) =>
				key === 'sandbox_user_files' ? saved : undefined,
		},
		() => ({ ...context(), files: [{ path, content: '' }] }),
	);

	const open = () => rejects(places.open('local', 'bo'), /Offline/);
	await open();
	saved = 'on';
	await open();
	let enabled = false;
	manager.user_files = () => enabled;
	await open();
	saved = 'off';
	enabled = true;
	await open();
	expect(plans).toEqual([undefined, path, undefined, path]);
});

test('no sandbox provider is offered without the extension', async () => {
	const places = agent_sandboxes(
		() => undefined,
		{ legacy_setting: () => undefined },
		context,
	);

	expect(places.providers()).toEqual([]);
	expect(places.text()).toBe('');
	await rejects(
		places.open('missing', 'bo'),
		/No sandbox provider missing is ready/,
	);
});
