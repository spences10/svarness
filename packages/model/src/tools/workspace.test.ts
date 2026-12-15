import type { ToolCall } from '@earendil-works/pi-ai';
import { ToolFailure } from '@svarness/core';
import type { WorkspaceTools } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { run_tool, workspace_tools } from './workspace.ts';

const codemode = (code: string): ToolCall => ({
	type: 'toolCall',
	id: 'c1',
	name: 'codemode',
	arguments: { code },
});

const tools = (
	run: (code: string) => Promise<string>,
): WorkspaceTools => ({
	read: async () => '',
	list: async () => '',
	codemode: run,
});

const text_of = (result: Awaited<ReturnType<typeof run_tool>>) =>
	result.content.map((c) => ('text' in c ? c.text : '')).join('');

const signal = new AbortController().signal;

test('a codemode failure written for the model reaches the model', async () => {
	const result = await run_tool(
		tools(async () => {
			throw new ToolFailure(
				'Codemode exceeded 16 workspace calls. Read fewer files in one call.',
			);
		}),
		codemode('for (;;) await tools.read({path:"a"})'),
		signal,
	);

	expect(result.isError).toBe(true);
	expect(text_of(result)).toBe(
		'Codemode exceeded 16 workspace calls. Read fewer files in one call.',
	);
});

test('any other codemode exception stays hidden from the model', async () => {
	const result = await run_tool(
		tools(async () => {
			throw new Error('/home/user/.env stack trace');
		}),
		codemode('return 1'),
		signal,
	);

	expect(result.isError).toBe(true);
	expect(text_of(result)).toBe(
		'Codemode failed. Check the snippet and tool limits.',
	);
});

test('the codemode description says what list returns and the call limit', () => {
	const tool = workspace_tools().find((t) => t.name === 'codemode');

	expect(tool?.description).toContain('one string');
	expect(tool?.description).toContain('16');
});

const file_call = (name: string, path: string): ToolCall => ({
	type: 'toolCall',
	id: 'f1',
	name,
	arguments: { path },
});

const failing = (error: Error): WorkspaceTools => ({
	read: async () => {
		throw error;
	},
	list: async () => {
		throw error;
	},
	codemode: async () => '',
});

test('a read or list ToolFailure reaches the model', async () => {
	for (const name of ['read', 'list']) {
		const result = await run_tool(
			failing(new ToolFailure('Not found: a.txt. Use list.')),
			file_call(name, 'a.txt'),
			signal,
		);

		expect(result.isError).toBe(true);
		expect(text_of(result)).toBe('Not found: a.txt. Use list.');
	}
});

test('any other read or list exception stays hidden from the model', async () => {
	for (const name of ['read', 'list']) {
		const result = await run_tool(
			failing(
				new Error('EACCES /home/user/.ssh/id_rsa, stack trace'),
			),
			file_call(name, 'a.txt'),
			signal,
		);

		expect(result.isError).toBe(true);
		expect(text_of(result)).toBe(
			`${name} failed. Check the path and tool limits.`,
		);
	}
});
