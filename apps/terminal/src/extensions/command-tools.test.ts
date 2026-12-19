import { log_redactor } from '@svarness/app/observe';
import type {
	HarnessApi,
	ExtensionSession,
	ExtensionTool,
} from '@svarness/domain/harness-api';
import { expect, test, vi } from 'vite-plus/test';
import {
	live_extension_session,
	replay_binding,
} from '../test/extensions.ts';

async function command(setup?: (api: HarnessApi) => void) {
	const { slot, services } = await live_extension_session();
	let caller!: ExtensionSession;
	let owner!: HarnessApi;
	await slot.found.register((api) => {
		api.register_command({
			name: 'check',
			description: 'Call an extension tool',
			run(_, ctx) {
				caller = ctx.session!;
			},
		});
	});
	await slot.found.register((api) => {
		owner = api;
		setup?.(api);
	});
	await slot.run('check', '');

	return { caller, owner, services, found: slot.found };
}

const lookup = (run: ExtensionTool['run']): ExtensionTool => ({
	name: 'lookup',
	description: 'Look up a value',
	parameters: { type: 'object' },
	run,
});

test('a command resolves current extension tools and gets hooked text or an error', async () => {
	const { caller, owner } = await command();

	const run = vi.fn<ExtensionTool['run']>(async ({ key }) => ({
		text: owner.helpers.text(key),
	}));

	owner.register_tool(lookup(run));
	owner.on('tool_call', ({ input }) => {
		if (input.key === 'private')
			return { block: true, reason: 'Not public' };
	});
	owner.on('tool_result', ({ text }) => ({
		text: `Result: ${text}`,
	}));
	await expect(
		caller.call_tool('lookup', { key: 'one' }),
	).resolves.toBe('Result: one');
	await expect(
		caller.call_tool('lookup', { key: 'private' }),
	).rejects.toThrow('Not public');
	expect(run).toHaveBeenCalledTimes(1);
	owner.register_tools([
		lookup(async () => ({ text: 'Missing', is_error: true })),
	]);
	await expect(caller.call_tool('lookup')).rejects.toThrow(
		'Result: Missing',
	);
	owner.register_tools([]);
	await expect(caller.call_tool('lookup')).rejects.toThrow(
		'unavailable',
	);
});

test('command tool errors and failure notices mask registered secrets, not successful text', async () => {
	const { slot } = await live_extension_session();
	const secret = 'opaque-private-value';
	const notify = vi.fn();
	slot.notify = notify;
	Object.assign(slot.command_host!.chat, {
		redact: log_redactor(
			undefined,
			undefined,
			() => slot.found.redactions,
		),
	});
	await slot.found.register((api) => {
		api.register_redactions(() => [secret]);
		api.register_tool(
			lookup(async ({ key }) => {
				if (key === 'fail') throw new Error('Failed ' + secret);

				return { text: secret };
			}),
		);
		api.on('tool_call', ({ input }) => {
			if (input.key === 'hook') throw new Error('Hook ' + secret);
		});
	});
	const rejected: string[] = [];
	await slot.found.register((api) => {
		api.register_command({
			name: 'find',
			description: 'Look up a value',
			async run(key, ctx) {
				try {
					return await ctx.session!.call_tool('lookup', { key });
				} catch (error) {
					rejected.push(String(error));
					throw new Error('Command ' + secret);
				}
			},
		});
	});
	await expect(slot.run('find', 'ok')).resolves.toEqual({
		kind: 'message',
		text: secret,
	});
	await slot.run('find', 'fail');
	await slot.run('find', 'hook');
	expect(rejected).toEqual([
		'Error: Failed [REDACTED:Known Secret]',
		'Error: Hook [REDACTED:Known Secret]',
	]);

	const notice =
		'/find failed: Error: Command [REDACTED:Known Secret]';

	expect(notify.mock.calls).toEqual([[notice], [notice]]);
});

test('a command reads the matching tool source on each call', async () => {
	let current: ExtensionTool[] = [];

	const { caller } = await command((api) => {
		api.register_tool_source(['lookup'], () => current);
	});

	current = [lookup(async () => ({ text: 'Available' }))];
	await expect(caller.call_tool('lookup')).resolves.toBe('Available');
	current = [];
	await expect(caller.call_tool('lookup')).rejects.toThrow(
		'unavailable',
	);
});

test('script-only tools stay out of direct command calls', async () => {
	const { caller, owner } = await command();
	const run = vi.fn(async () => ({ text: 'Script result' }));
	owner.register_tool({ ...lookup(run), codemode: 'only' });
	await expect(caller.call_tool('lookup')).rejects.toThrow();
	expect(run).not.toHaveBeenCalled();
});

test('replay policy follows the registered descriptor, not its name', async () => {
	const { caller, owner } = await command();
	const name = 'workflow';

	const ordinary = {
		...lookup(async () => ({ text: 'Ordinary tool' })),
		name,
	};

	owner.register_tool(ordinary);
	await expect(caller.call_tool(name)).resolves.toBe('Ordinary tool');
	owner.register_tools([]);
	owner.register_tool(
		owner.replay!.bind({
			...replay_binding,
			tool: { ...replay_binding.tool, name },
		}),
	);
	await expect(caller.call_tool(name)).rejects.toThrow(
		'Only inspect, preview and verify',
	);
	owner.register_tools([]);
	await expect(
		caller.call_tool(name, { action: 'run' }),
	).rejects.toThrow('unavailable');
	owner.register_tools([ordinary]);
	await expect(
		caller.call_tool(name, { action: 'run' }),
	).resolves.toBe('Ordinary tool');
});

test('commands cannot dispatch built-ins or bypass replay action checks', async () => {
	const source = vi.fn(() => []);
	const unrelated = vi.fn(() => 'unused');

	const { caller, owner } = await command((api) => {
		api.register_tool_source(['other'], source);
	});

	const replay = owner.replay!.bind(replay_binding);
	owner.register_tool(replay);
	const seen: string[] = [];
	owner.on('tool_call', ({ name }) => {
		seen.push(name);

		return { block: true, reason: 'Stopped before execution' };
	});
	await expect(caller.call_tool('read')).rejects.toThrow(
		'unavailable',
	);

	for (const action of ['run', 'capture'])
		await expect(
			caller.call_tool(replay.name, {
				action,
				get case_name() {
					return unrelated();
				},
			}),
		).rejects.toThrow('Only inspect, preview and verify');

	expect(source).not.toHaveBeenCalled();
	expect(unrelated).not.toHaveBeenCalled();
	await expect(
		caller.call_tool(replay.name, { action: 'inspect' }),
	).rejects.toThrow('Stopped before execution');
	expect(seen).toEqual([replay.name]);
});

test('every replay binding checks the requested action before and after mapping', async () => {
	const { caller, found } = await command((api) => {
		api.register_tool(api.replay!.bind(replay_binding));
	});

	const mapped = vi.fn(() => ({
		action: 'run' as const,
		case_name: 'fix',
	}));

	const name = 'another_trial';
	await found.register((api) => {
		api.register_tool(
			api.replay!.bind({
				...replay_binding,
				tool: { ...replay_binding.tool, name },
				parse: mapped,
			}),
		);
		api.on('tool_call', ({ input }) => {
			Reflect.set(input, 'action', 'run');
		});
	});
	await expect(
		caller.call_tool(name, { action: 'run' }),
	).rejects.toThrow('Only inspect, preview and verify');
	expect(mapped).not.toHaveBeenCalled();
	await expect(
		caller.call_tool(name, { action: 'preview' }),
	).rejects.toThrow('Replay action changed');
	expect(mapped).toHaveBeenCalledOnce();
	found.dispose();
	await expect(
		caller.workflow!.replay({ action: 'inspect' }),
	).rejects.toThrow();
});

test('hook listeners cannot change the call seen by other listeners or the tool', async () => {
	const { caller, owner, found } = await command();
	const seen: unknown[] = [];
	owner.register_tool(
		lookup(async (input) => {
			seen.push(input);

			return { text: 'original' };
		}),
	);
	let token: object | undefined;
	owner.on('tool_call', (call, ctx) => {
		token = ctx.call_token;
		call.name = 'different';

		if (Array.isArray(call.input.nested))
			call.input.nested[0] = 'changed';
	});
	owner.on('tool_result', (result) => {
		if (Array.isArray(result.input.nested))
			result.input.nested[0] = 'changed again';

		return { text: 'replacement' };
	});
	await found.register((api) => {
		api.on('tool_call', ({ name, input }) => {
			const { nested } = input;

			if (
				name === 'lookup' &&
				Array.isArray(nested) &&
				nested[0] === 'private'
			)
				return { block: true, reason: 'Denied' };
		});
		api.on('tool_result', (result, ctx) => {
			expect(token).toBeDefined();
			expect(Object.isFrozen(token)).toBe(true);
			expect(ctx.call_token).toBe(token);
			seen.push(result);
		});
	});
	await expect(
		caller.call_tool('lookup', { nested: ['private'] }),
	).rejects.toThrow('Denied');
	const input = { nested: ['public'] };
	await expect(caller.call_tool('lookup', input)).resolves.toBe(
		'replacement',
	);
	expect(seen).toEqual([
		input,
		{ name: 'lookup', input, is_error: false, text: 'replacement' },
	]);
});

test('a session switch during a tool hook prevents execution', async () => {
	const { caller, owner, services, found } = await command();
	const run = vi.fn(async () => ({ text: 'Wrong session' }));
	owner.register_tool(lookup(run));
	owner.on('tool_call', () => {
		services.new_session();
	});
	const next = vi.fn(() => {});
	await found.register((api) => api.on('tool_call', next));
	await expect(caller.call_tool('lookup')).rejects.toThrow();
	expect(run).not.toHaveBeenCalled();
	expect(next).not.toHaveBeenCalled();
});

test('a switch during a result handler stops delivery to later extensions', async () => {
	const { caller, owner, services, found } = await command();
	owner.register_tool(lookup(async () => ({ text: 'previous' })));
	owner.on('tool_result', () => {
		services.new_session();
	});
	const next = vi.fn(() => {});
	await found.register((api) => api.on('tool_result', next));
	await expect(caller.call_tool('lookup')).rejects.toThrow();
	expect(next).not.toHaveBeenCalled();
});

test('switching sessions aborts a running tool and discards its late result', async () => {
	const { caller, owner, services } = await command();
	const started = Promise.withResolvers<AbortSignal>();
	const finish = Promise.withResolvers<void>();

	const run = vi.fn<ExtensionTool['run']>(async (_, signal) => {
		started.resolve(signal);
		await finish.promise;

		return { text: 'Late result' };
	});

	owner.register_tool(lookup(run));
	const forwarded = vi.fn(() => {});
	owner.events.on('output', forwarded);
	owner.on('tool_result', ({ text }) =>
		owner.events.emit('output', text),
	);
	const pending = caller.call_tool('lookup');
	const signal = await started.promise;
	services.new_session();
	finish.resolve();
	expect(signal.aborted).toBe(true);
	await expect(pending).rejects.toBe(signal.reason);
	expect(forwarded).not.toHaveBeenCalled();
	await expect(caller.call_tool('lookup')).rejects.toThrow();
	expect(run).toHaveBeenCalledTimes(1);
});
