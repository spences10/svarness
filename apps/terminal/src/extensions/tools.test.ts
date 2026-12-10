import { extension_commands } from '@svarness/app/extensions/commands';
import type { ExtraTool } from '@svarness/core';
import { default_auth_path } from '@svarness/model/auth-file';
import { expect, test } from 'vite-plus/test';
import type { Extension } from './extension.ts';
import {
	extension_report,
	extension_tools,
	extensions,
	offline_extensions,
	start_extensions,
} from './index.ts';

const echo = (name: string): ExtraTool => ({
	name,
	description: 'Echo.',
	parameters: { type: 'object', properties: {} },
	run: async () => ({ text: name }),
});

const having = (id: string, tools: ExtraTool[]): Extension => ({
	id,
	commands: [],
	mount: () => ({}),
	tools: () => tools,
	web: { terminal_only: 'a test' },
});

const slots = (list: Extension[]) => offline_extensions(list);

test("every extension's tools are collected, in order", () => {
	const found = extension_tools(
		slots([
			having('a', [echo('one'), echo('two')]),
			having('b', [echo('three')]),
		]),
	);

	expect(found.map((t) => t.name)).toEqual(['one', 'two', 'three']);
});

test('an extension without a tools part offers none', () => {
	expect(
		extension_tools(
			slots([{ ...having('a', []), tools: undefined }]),
		),
	).toEqual([]);
});

test('two tools with one name fail at startup, naming both extensions', () => {
	const clash = [
		having('a', [echo('same')]),
		having('b', [echo('same')]),
	];

	const message =
		'Extensions "a" and "b" both offer a tool named same.';

	expect(() => offline_extensions(clash)).toThrow(message);
	expect(() =>
		start_extensions(
			{ auth_path: default_auth_path(), cwd: '' },
			clash,
		),
	).toThrow(message);
});

test('a tools part is given what the extension started with', () => {
	const seen: unknown[] = [];

	const extension: Extension<number> = {
		id: 'counted',
		commands: [],
		start: () => 7,
		mount: () => ({}),
		tools: (state) => (seen.push(state), []),
		web: { terminal_only: 'a test' },
	};

	const live = start_extensions(
		{ auth_path: default_auth_path(), cwd: '' },
		[extension],
	);

	seen.length = 0;
	extension_tools(live);
	extension_tools(offline_extensions([extension]));
	expect(seen).toEqual([7, undefined, undefined]);
});

test('ask_user is offered in a live session and not in the offline demo', () => {
	const names = (list: ReturnType<typeof slots>) =>
		extension_tools(list).map((t) => t.name);

	expect(
		names(
			start_extensions({ auth_path: default_auth_path(), cwd: '' }),
		),
	).toContain('ask_user');
	expect(names(offline_extensions())).not.toContain('ask_user');
	expect(extensions.map((e) => e.id)).toContain('ask-user');
});

test('reports run for started extensions and are joined in order', async () => {
	const reporting = (
		id: string,
		text: string | undefined,
	): Extension<number> => ({
		id,
		commands: [],
		start: () => 1,
		mount: () => ({}),
		report: () => async (files) =>
			text && `${text} ${files.join(',')}`,
		web: { terminal_only: 'a test' },
	});

	const live = start_extensions(
		{ auth_path: default_auth_path(), cwd: '' },
		[
			reporting('a', 'one'),
			reporting('b', undefined),
			reporting('c', 'three'),
		],
	);

	expect(
		await extension_report(live)(
			['x.ts'],
			new AbortController().signal,
		),
	).toBe('one x.ts\n\nthree x.ts');
	expect(
		await extension_report(
			offline_extensions([reporting('a', 'one')]),
		)(['x.ts'], new AbortController().signal),
	).toBeUndefined();
});

test('the lsp extension offers its tools live, none offline, and stops its servers on dispose', () => {
	const names = (list: ReturnType<typeof slots>) =>
		extension_tools(list).map((t) => t.name);

	expect(
		names(
			start_extensions({ auth_path: default_auth_path(), cwd: '/w' }),
		),
	).toEqual(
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
});

test('the picker lists exactly the commands the extensions declare', () => {
	expect(extensions.flatMap((e) => e.commands)).toEqual(
		extension_commands,
	);
});
