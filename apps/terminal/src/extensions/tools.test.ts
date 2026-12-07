import type { ExtraTool } from '@svarness/core';
import { expect, test } from 'bun:test';
import type { Extension } from './extension';
import {
	extension_tools,
	extensions,
	offline_extensions,
	start_extensions,
} from '.';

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
	expect(() => start_extensions({ auth_path: '' }, clash)).toThrow(
		message,
	);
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

	const live = start_extensions({ auth_path: '' }, [extension]);
	seen.length = 0;
	extension_tools(live);
	extension_tools(offline_extensions([extension]));
	expect(seen).toEqual([7, undefined, undefined]);
});

test('ask_user is offered in a live session and not in the offline demo', () => {
	const names = (list: ReturnType<typeof slots>) =>
		extension_tools(list).map((t) => t.name);

	expect(names(start_extensions({ auth_path: '' }))).toContain(
		'ask_user',
	);
	expect(names(offline_extensions())).not.toContain('ask_user');
	expect(extensions.map((e) => e.id)).toContain('ask-user');
});
