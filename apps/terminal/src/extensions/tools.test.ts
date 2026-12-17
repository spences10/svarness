import { commands } from '@svarness/app/commands/commands';
import { extension_commands } from '@svarness/app/extensions/commands';
import type { ExtensionTool } from '@svarness/domain/extension-api';
import { create_workspace_tools } from '@svarness/local';
import { run_call } from '@svarness/model';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { extension_workspace } from '../test/extensions.ts';
import {
	extension_report,
	extension_tools,
	extensions,
	offline_extensions,
	session_commands,
	start_extensions,
	type ExtensionRuntime,
} from './index.ts';

const live = { auth_path: '/w/auth.json', cwd: '/w' };

const names = (runtime: ExtensionRuntime) =>
	extension_tools(runtime).map((tool) => tool.name);

const echo = (name: string, text = name): ExtensionTool => ({
	name,
	description: 'Echo.',
	parameters: { type: 'object', properties: {} },
	run: async () => ({ text }),
});

test("every extension's tools are collected in registration order", async () => {
	const runtime = offline_extensions([]);
	const { found } = runtime.user;
	await found.register((api) => {
		api.register_tool(echo('one'));
		api.register_tool(echo('two'));
	});
	await found.register((api) => api.register_tool(echo('three')));

	expect(names(runtime)).toEqual(['one', 'two', 'three']);
});

test('an extension that only registers a command offers no tools', async () => {
	const runtime = offline_extensions([]);
	await runtime.user.found.register((api) =>
		api.register_command({
			name: 'hello',
			description: 'Say hello',
			run: () => 'Hello',
		}),
	);
	expect(extension_tools(runtime)).toEqual([]);
});

test('duplicate tools fail registration without replacing the first owner, live or offline', async () => {
	for (const runtime of [
		start_extensions(live, []),
		offline_extensions([]),
	]) {
		const register = (file: string) =>
			runtime.user.found.register(
				(api) => api.register_tool(echo('same', file)),
				file,
			);

		await register('a');
		await expect(register('b')).rejects.toThrow(
			'Tool name "same" is already taken.',
		);
		expect(names(runtime)).toEqual(['same']);
		const [tool] = extension_tools(runtime);
		expect(await tool.run({}, new AbortController().signal)).toEqual({
			text: 'a',
		});
	}
});

test('tool sources read the workspace of the runtime that registered them', async () => {
	const runtime = start_extensions(live, []);
	const offline = offline_extensions([]);

	for (const { user } of [runtime, offline])
		await user.found.register((api) => {
			api.register_tool_source(['workspace'], () =>
				api.cwd ? [echo('workspace', api.cwd)] : [],
			);
		});

	const [tool] = extension_tools(runtime);
	expect(await tool.run({}, new AbortController().signal)).toEqual({
		text: live.cwd,
	});
	expect(extension_tools(offline)).toEqual([]);
});

test('the offline demo does not load shipped tools', async () => {
	const runtime = offline_extensions(
		extensions.filter((bundle) => 'files' in bundle),
	);

	await runtime.user.ready;
	expect(names(runtime)).toEqual([]);
});

test('hooks see both direct and scripted calls on dynamically registered tools', async () => {
	const workspace = extension_workspace();
	const runtime = start_extensions(workspace, []);
	const { user } = runtime;
	onTestFinished(() => user.found.dispose());
	await user.found.register((api) =>
		api.register_tools([
			{ ...echo('lookup'), codemode: 'also' },
			{ ...echo('details'), codemode: 'only' },
		]),
	);
	const seen: string[] = [];
	await user.found.register((api) => {
		api.on('tool_call', ({ name }) => {
			seen.push('before ' + name);
		});
		api.on('tool_result', ({ name }) => {
			seen.push('after ' + name);
		});
	});
	const ports = await create_workspace_tools(workspace.cwd);

	const calls: Parameters<typeof run_call>[0][] = [
		{
			type: 'toolCall',
			id: 'direct',
			name: 'lookup',
			arguments: {},
		},
		{
			type: 'toolCall',
			id: 'script',
			name: 'codemode',
			arguments: {
				code: 'return await tools.details({})',
			},
		},
	];

	for (const call of calls) {
		const { result } = await run_call(
			call,
			{
				messages: [],
				signal: new AbortController().signal,
				on_event() {},
				extra_tools: extension_tools(runtime),
				hooks: user.hooks,
			},
			() => {},
			ports,
		);

		expect(result.isError).toBe(false);
	}

	expect(seen).toEqual([
		'before lookup',
		'after lookup',
		'before codemode',
		'before details',
		'after details',
		'after codemode',
	]);
});

test('reports from separate extensions skip empty results and join in order', async () => {
	const runtime = start_extensions(live, []);

	for (const text of ['one', undefined, 'three'])
		await runtime.user.found.register((api) =>
			api.on(
				'files_changed',
				({ files }) => text && `${text} ${files.join(',')}`,
			),
		);

	const signal = new AbortController().signal;
	expect(await extension_report(runtime)(['x.ts'], signal)).toBe(
		'one x.ts\n\nthree x.ts',
	);
	expect(
		await extension_report(offline_extensions())(['x.ts'], signal),
	).toBeUndefined();
});

test('the offline picker adds only commands from offline-enabled packages', async () => {
	expect(extensions.flatMap((e) => e.commands)).toEqual(
		extension_commands,
	);
	const runtime = offline_extensions();
	onTestFinished(() => runtime.user.found.dispose());
	await runtime.user.ready;
	expect(runtime.user.found.failed).toEqual([]);

	const enabled = extensions.filter(
		(bundle) => 'offline' in bundle && bundle.offline,
	);

	expect(runtime.user.found.loaded).toEqual(
		enabled.flatMap((bundle) =>
			'files' in bundle ? bundle.files : [],
		),
	);

	const extra = runtime.user.commands.filter(
		({ id }) => !commands.some((entry) => entry.id === id),
	);

	expect(session_commands(runtime)).toEqual([...commands, ...extra]);
});
