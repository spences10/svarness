import { open_test_session } from '@svarness/app/test/session';
import type {
	ExtensionContext,
	ExtensionApi,
} from '@svarness/domain/extension-api';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import {
	extension_workspace,
	live_extension_session,
} from '../test/extensions.ts';
import { start_extensions } from './index.ts';

test('only the original /eval arguments can request a save', async () => {
	const workspace = extension_workspace();
	const file = join(workspace.cwd, 'commands.mjs');
	writeFileSync(
		file,
		`
		export default function setup(api) {
			for (const name of ['other', 'eval'])
				api.register_command({
					name, description: 'Test cases',
					async run(args, ctx) {
						return await ctx.replay.save_requested_case('save rewritten') ?? 'save rewritten';
					}
				});
		}
	`,
	);

	const { user: slot } = start_extensions({
		...workspace,
		extension_files: [file],
	});

	onTestFinished(() => slot.found.dispose());
	const { chat, session, close } = open_test_session();
	onTestFinished(close);
	const notify = vi.fn();
	slot.notify = notify;
	slot.host = {
		conversation: () => ({ chat, services: session.services }),
	};
	await slot.ready;
	expect(slot.found.failed).toEqual([]);
	expect(slot.found.command('eval')?.file).toBe(file);

	for (const [name, args] of [
		['other', 'save unrelated'],
		['eval', 'recommend'],
	] as const)
		expect(await slot.run(name, args)).toMatchObject({
			text: 'save rewritten',
		});
	expect(notify).not.toHaveBeenCalled();
	await slot.run('eval', 'save original');
	expect(notify).toHaveBeenCalledWith(
		expect.stringContaining('No turn has changed files yet'),
	);
});

test('registered replay stays behind tool hooks, trust and the active session', async () => {
	const { slot, services } = await live_extension_session();
	let command!: ExtensionContext;
	let owner!: ExtensionApi;
	await slot.found.register((api) => {
		owner = api;
		expect(api.replay!.tool).not.toHaveProperty('run');
		expect(api.replay).not.toHaveProperty('save_requested_case');
		api.register_tool(api.replay!.tool);
		api.register_command({
			name: 'check',
			description: 'Check a case',
			run(_, ctx) {
				command = ctx;
			},
		});
		api.on('tool_call', ({ input }) => {
			if (input.action === 'preview')
				return { block: true, reason: 'Preview blocked' };
		});
		api.on('tool_result', ({ input }) => {
			if (input.action === 'inspect') return { text: 'Inspected' };
		});
	});
	await expect(
		slot.found.register((api) => {
			api.register_tool(owner.replay!.tool);
		}),
	).rejects.toThrow('Unknown tool descriptor');
	await slot.run('check', '');
	const workflow = command.session!.workflow!;
	await expect(workflow.replay({ action: 'inspect' })).resolves.toBe(
		'Inspected',
	);
	await expect(
		workflow.replay({ action: 'preview' }),
	).rejects.toThrow('Preview blocked');
	await expect(
		workflow.replay({ action: 'verify', case_name: 'test' }),
	).rejects.toThrow('trusted workspace');
	owner.register_tools([]);
	await expect(
		workflow.replay({ action: 'inspect' }),
	).rejects.toThrow('unavailable');
	owner.register_tool(owner.replay!.tool);
	services.new_session();
	await expect(
		workflow.replay({ action: 'inspect' }),
	).rejects.toThrow();
	expect(() => command.replay!.turns()).toThrow();
	await expect(
		command.replay!.save_requested_case(),
	).rejects.toThrow();
});
