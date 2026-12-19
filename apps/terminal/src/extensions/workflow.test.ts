import * as capture from '@svarness/app/commands/eval-capture';
import type {
	ExtensionContext,
	ExtensionSlashCommand,
	ExtensionToolDescriptor,
	HarnessApi,
} from '@svarness/domain/harness-api';
import { expect, test, vi } from 'vite-plus/test';
import {
	live_extension_session,
	replay_binding,
} from '../test/extensions.ts';

test('only the registered action can capture the original command arguments', async () => {
	const { slot } = await live_extension_session();

	using save = vi.spyOn(capture, 'save_requested_case');
	const notify = vi.fn();
	slot.notify = notify;

	const indices = { name_index: 0, turn_index: 2, argv_index: 4 };

	const command: ExtensionSlashCommand = {
		name: 'snapshot',
		description: 'Record changes',
		capture: {
			action: 'keep',
			parse(tokens) {
				if (!tokens.length) return {};

				if (tokens[0].raw === 'skip') return;
				Reflect.set(tokens[0], 'raw', 'replaced');

				return indices;
			},
		},
		async run(_, { replay }) {
			indices.name_index = 1;
			await replay!.save_requested_case();

			return 'keep rewritten';
		},
	};

	await slot.found.register((api) => {
		api.register_command(command);
		api.register_command({
			...command,
			name: 'other',
			capture: undefined,
		});
	});

	for (const [name, args] of [
		['other', 'keep original'],
		['snapshot', 'inspect'],
		['snapshot', 'keep skip'],
	])
		expect(await slot.run(name, args)).toMatchObject({
			text: 'keep rewritten',
		});

	expect(save).not.toHaveBeenCalled();
	indices.name_index = 0;
	await slot.run(
		'snapshot',
		`keep original at 2 check node --key="a b" '' 'a\\b'`,
	);
	await slot.run('snapshot', 'keep');
	expect(notify).toHaveBeenLastCalledWith(
		expect.stringContaining('No turn has changed files yet'),
	);
	expect(save.mock.calls.map(([request]) => request)).toEqual([
		{
			name: 'original',
			turn: 2,
			argv: ['node', '--key=a b', '', 'a\\b'],
		},
		{},
	]);
});

test('invalid capture selections never fall back to the latest turn', async () => {
	const { slot } = await live_extension_session();
	using save = vi.spyOn(capture, 'save_requested_case');
	const notify = vi.fn();
	slot.notify = notify;
	await slot.found.register((api) => {
		api.register_command({
			name: 'snapshot',
			description: 'Record changes',
			capture: {
				action: 'keep',
				parse(tokens) {
					if (tokens[0].raw === 'empty') return {};

					return { turn_index: 1 };
				},
			},
			async run(_, { replay }) {
				await replay!.save_requested_case();
			},
		});
	});

	for (const args of ['empty', 'at', 'at 2.0', 'at "2', 'at 2\\']) {
		await slot.run('snapshot', 'keep ' + args);
		expect(notify).toHaveBeenCalledOnce();
		notify.mockClear();
	}

	expect(save).not.toHaveBeenCalled();
});

test('model replay masks service errors and keeps the explicit action and cancellation signal', async () => {
	const { slot } = await live_extension_session();
	Object.assign(slot.command_host!.chat, {
		redact: (text: string) => text.replace('secret', 'hidden'),
	});
	using inspect = vi.spyOn(capture, 'replay_turns');
	inspect.mockImplementationOnce(() => {
		throw new Error('Service failed: secret');
	});
	await slot.found.register((api) => {
		api.register_tool(
			api.replay!.bind({
				...replay_binding,
				parse: (input) =>
					input.action === 'preview'
						? { action: 'run', case_name: 'fix' }
						: replay_binding.parse(input),
			}),
		);
	});
	const [tool] = slot.found.tools;
	expect(tool.inherit).toBe(false);
	const signal = new AbortController().signal;
	await expect(
		tool.run({ action: 'inspect' }, signal),
	).resolves.toEqual({
		is_error: true,
		text: 'Service failed: hidden',
	});
	await expect(
		tool.run({ action: 'preview' }, signal),
	).resolves.toMatchObject({
		is_error: true,
		text: 'Replay action changed.',
	});
	await expect(
		tool.run({ action: 'inspect' }, AbortSignal.abort()),
	).rejects.toThrow();
	expect(inspect).toHaveBeenCalledOnce();
});

test('registered replay stays behind tool hooks, trust and the active session', async () => {
	const { slot, services } = await live_extension_session();
	using save = vi.spyOn(capture, 'save_requested_case');
	const { chat } = slot.command_host!;
	Object.assign(chat, {
		redact: (text: string) => text.replace('secret', 'hidden'),
	});
	chat.restore([
		{ role: 'user', text: 'Fix secret' },
		{
			role: 'assistant',
			text: 'Done',
			changes: [
				{ path: 'a', before: 'old', after: 'new', status: 'applied' },
			],
		},
	]);

	let command!: ExtensionContext;
	let owner!: HarnessApi;
	let descriptor!: ExtensionToolDescriptor;
	await slot.found.register((api) => {
		owner = api;
		expect(api.replay!.actions).toContain('preview');
		descriptor = api.replay!.bind(replay_binding);
		expect(descriptor).not.toHaveProperty('run');
		expect(api.replay).not.toHaveProperty('save_requested_case');
		api.register_tool(descriptor);
		api.register_tool({
			...replay_binding.tool,
			name: replay_binding.advice,
			async run({ case_name }) {
				return { text: 'Advice: ' + api.helpers.text(case_name) };
			},
		});
		api.register_command({
			name: 'check',
			description: 'Check a case',
			capture: { action: 'keep', parse: () => ({}) },
			run(_, ctx) {
				command = ctx;
			},
		});
		api.on('tool_call', ({ input }, ctx) => {
			expect(ctx.replay).toBeUndefined();

			if (input.action === 'preview')
				return { block: true, reason: 'Preview blocked' };
		});
		api.on('tool_result', ({ input }) => {
			if (input.action === 'inspect') return { text: 'Inspected' };
		});
	});
	await expect(
		slot.found.register((api) => {
			api.register_tool(descriptor);
		}),
	).rejects.toThrow('Unknown tool descriptor');
	await slot.run('check', 'keep');
	expect(command.replay!.turns()).toEqual([
		{ turn: 1, preview: 'Fix hidden' },
	]);
	const workflow = command.session!.workflow!;
	await expect(workflow.advice('fix')).resolves.toBe('Advice: fix');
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
	owner.register_tool(descriptor);
	services.new_session();
	await expect(
		workflow.replay({ action: 'inspect' }),
	).rejects.toThrow();
	expect(() => command.replay!.turns()).toThrow();
	await expect(
		command.replay!.save_requested_case(),
	).rejects.toThrow();
	expect(save).not.toHaveBeenCalled();
});
