import type { ToolCall } from '@earendil-works/pi-ai';
import type {
	HookedCall,
	ReplyInput,
	WorkspaceTools,
} from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { run_call } from './tool-dispatch.ts';

const call = (
	name: string,
	args: ToolCall['arguments'],
): ToolCall => ({
	type: 'toolCall',
	id: 'call-1',
	name,
	arguments: args,
});

const tools = (read: string[]): WorkspaceTools => ({
	read: async (path) => {
		read.push(path);

		return `contents of ${path}`;
	},
	list: async () => 'a\nb',
	codemode: async () => 'ran',
});

const input = (hooks: ReplyInput['hooks']): ReplyInput => ({
	messages: [],
	signal: new AbortController().signal,
	on_event: () => {},
	hooks,
});

const text_of = (result: { content: { type: string }[] }) =>
	result.content
		.map((block) => ('text' in block ? block.text : ''))
		.join('');

test('a before hook sees a built-in call and its reason blocks it', async () => {
	const read: string[] = [];
	const seen: HookedCall[] = [];

	const hooks = {
		before: async (hooked: HookedCall) => {
			seen.push(hooked);

			return hooked.input.path === '.env'
				? 'Blocked by my extension.'
				: undefined;
		},
	};

	const blocked = await run_call(
		call('read', { path: '.env' }),
		input(hooks),
		() => {},
		tools(read),
	);

	expect(blocked.result.isError).toBe(true);
	expect(text_of(blocked.result)).toBe('Blocked by my extension.');
	// The tool did not run.
	expect(read).toEqual([]);

	const allowed = await run_call(
		call('read', { path: 'README.md' }),
		input(hooks),
		() => {},
		tools(read),
	);

	expect(text_of(allowed.result)).toBe('contents of README.md');
	expect(seen).toEqual([
		{ name: 'read', input: { path: '.env' } },
		{ name: 'read', input: { path: 'README.md' } },
	]);
});

test('an after hook replaces the text the model reads', async () => {
	const { result } = await run_call(
		call('read', { path: 'README.md' }),
		input({
			after: async (_, { text, is_error }) =>
				is_error ? undefined : text.replace('README', '[hidden]'),
		}),
		() => {},
		tools([]),
	);

	expect(text_of(result)).toBe('contents of [hidden].md');
});

test('without hooks a call runs as it always did', async () => {
	const { result } = await run_call(
		call('read', { path: 'a.md' }),
		input(undefined),
		() => {},
		tools([]),
	);

	expect(text_of(result)).toBe('contents of a.md');
});
