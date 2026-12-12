import type { ToolCall } from '@earendil-works/pi-ai';
import type {
	ExtraTool,
	HookedCall,
	ReplyInput,
	WorkspaceTools,
} from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { run_call } from './dispatch.ts';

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

test.each(['block', 'ok', 'error', 'throw'])(
	'MCP %s: direct and scripted calls apply the same hooks once',
	async (word) => {
		const name = 'mcp__docs__find';
		const image = { data: 'abc', mime: 'image/png' };
		const events: string[] = [];

		const tool: ExtraTool = {
			name,
			parameters: {},
			description: '',
			codemode: 'also',
			async run({ word }) {
				events.push('run');

				if (word === 'throw') throw new Error('exception');

				return {
					text: 'secret',
					is_error: word === 'error',
					images: [image],
				};
			},
		};

		const reply = input({
			before: async ({ name, input }) => {
				events.push(`before ${name}`);

				return input.word === 'block' ? 'denied' : undefined;
			},
			after: async ({ name }, { text, is_error }) => {
				events.push(`after ${name} ${text} ${is_error}`);

				return name === 'codemode' ? `outer ${text}` : 'masked';
			},
		});

		reply.extra_tools = [tool];

		const failed = word !== 'ok';
		const text = word === 'block' ? 'denied' : 'masked';
		const expected = [`before ${name}`];

		if (word !== 'block')
			expected.push(
				'run',
				`after ${name} ${word === 'throw' ? 'exception' : 'secret'} ${failed}`,
			);

		const { result } = await run_call(
			call(name, { word }),
			reply,
			() => {},
		);

		expect(events.splice(0)).toEqual(expected);
		expect(result.isError).toBe(failed);
		expect(text_of(result)).toBe(text);

		if (word === 'ok')
			expect(result.content[1]).toEqual({
				type: 'image',
				data: image.data,
				mimeType: image.mime,
			});

		reply.extra_tools = [{ ...tool, codemode: 'only' }];
		const workspace = tools([]);
		workspace.codemode = async (code, signal, extra = []) => {
			const inner = await extra[0].run({ word: code }, signal);
			expect(!!inner.is_error).toBe(failed);

			if (word === 'ok') expect(inner.images).toEqual([image]);

			return inner.text;
		};

		const outer = await run_call(
			call('codemode', { code: word }),
			reply,
			() => {},
			workspace,
		);

		expect(events).toEqual([
			'before codemode',
			...expected,
			`after codemode ${text} false`,
		]);
		expect(text_of(outer.result)).toBe(`outer ${text}`);
	},
);
