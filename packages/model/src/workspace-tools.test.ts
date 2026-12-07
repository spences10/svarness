import type { ToolCall } from '@earendil-works/pi-ai';
import { ToolFailure, type WorkspaceTools } from '@svarness/core';
import { expect, test } from 'bun:test';
import { run_tool, workspace_tools } from './workspace-tools';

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
	const tool = workspace_tools.find((t) => t.name === 'codemode');

	expect(tool?.description).toContain('one string');
	expect(tool?.description).toContain('16');
});
