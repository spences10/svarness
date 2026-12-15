import { commands } from '@svarness/app/commands/commands';
import { extension_commands } from '@svarness/app/extensions/commands';
import type { ExtensionTool } from '@svarness/domain/extension-api';
import { LspSession } from '@svarness/lsp';
import { expect, test, vi } from 'vite-plus/test';
import {
	ask_user,
	extension_report,
	extension_tools,
	extensions,
	lsp,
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

test('ask_user is offered in a live session and not in the offline demo', () => {
	expect(names(start_extensions(live, [ask_user]))).toContain(
		'ask_user',
	);
	expect(names(offline_extensions())).not.toContain('ask_user');
	expect(extensions.map((e) => e.id)).toContain('ask-user');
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

test('the lsp extension offers its tools live, none offline, and stops its servers on dispose', () => {
	using stop = vi.spyOn(LspSession.prototype, 'stop');
	const runtime = start_extensions(live, [lsp]);
	expect(names(runtime)).toEqual(
		expect.arrayContaining([
			'lsp_diagnostics',
			'lsp_hover',
			'lsp_definition',
			'lsp_references',
			'lsp_document_symbols',
		]),
	);
	expect(names(offline_extensions())).not.toContain('lsp_hover');
	expect(extensions.map((e) => e.id)).toContain('lsp');
	runtime.user.found.dispose();
	expect(stop).toHaveBeenCalledOnce();
	expect(extension_tools(runtime)).toEqual([]);
});

test('the picker lists exactly the commands the extensions declare', () => {
	expect(extensions.flatMap((e) => e.commands)).toEqual(
		extension_commands,
	);
	expect(session_commands(offline_extensions())).toEqual(commands);
});
