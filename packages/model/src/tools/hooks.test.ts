import type { ToolCall } from '@earendil-works/pi-ai';
import type {
	HookedCall,
	ReplyInput,
	WorkspaceTools,
} from '@svarness/domain';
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

test('a batch reaches the before hook and writer as one request', async () => {
	const batch = {
		path: 'a',
		edits: [
			{ old_text: 'one', new_text: '1' },
			{ old_text: 'two', new_text: '' },
		],
	};

	const seen: HookedCall[] = [];

	const { result } = await run_call(
		call('edit_file', batch),
		{
			...input({
				async before(hooked) {
					seen.push(hooked);

					return undefined;
				},
			}),
			async on_change(request) {
				expect(seen).toEqual([{ name: 'edit_file', input: batch }]);
				expect(request).toEqual(batch);

				return 'Updated a.';
			},
		},
		() => {},
	);

	expect(text_of(result)).toBe('Updated a.');
});

test('invalid or mixed edit arguments never reach the writer', async () => {
	const edit = { old_text: 'x', new_text: 'y' };

	for (const args of [
		{ edits: [] },
		{ edits: [edit], ...edit },
		{ edits: [edit, null] },
		{ edits: [{ ...edit, extra: true }] },
		{ edits: [{ ...edit, old_text: '' }] },
		{ edits: [{ ...edit, new_text: 1 }] },
	]) {
		const { result } = await run_call(
			call('edit_file', { path: 'a', ...args }),
			{
				...input(undefined),
				async on_change() {
					throw new Error('Unexpected change');
				},
			},
			() => {},
		);

		expect(result.isError).toBe(true);
	}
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

test('only parsed calls reach hooks, which can mask clipped errors without losing images', async () => {
	const seen: string[] = [];
	const text = 'x'.repeat(32_000);
	const images = [{ data: 'abc', mime: 'image/png' }];
	const request = call('lookup', {});
	const start = () => seen.push('start');

	const ports = input({
		async before() {
			seen.push('before');

			return undefined;
		},
		async after(_, result) {
			seen.push('after');
			expect(result).toEqual({ text, is_error: true });

			return '[masked]';
		},
	});

	ports.extra_tools = [
		{
			name: request.name,
			description: 'Look up a record.',
			parameters: { type: 'object' },
			async run() {
				seen.push('run');

				return { text: text + 'tail', is_error: true, images };
			},
		},
	];

	const bad = { ...request, argumentsError: 'private' };
	const invalid = await run_call(bad, ports, start);
	expect(invalid.result.isError).toBe(true);
	expect(text_of(invalid.result)).toBe(
		'Invalid lookup arguments: expected an object.',
	);
	expect(seen).toEqual([]);

	const { result } = await run_call(request, ports, start);
	expect(seen).toEqual(['before', 'start', 'run', 'after']);
	expect(result.isError).toBe(true);
	expect(result.content).toEqual([
		{ type: 'text', text: '[masked]' },
		{ type: 'image', data: 'abc', mimeType: 'image/png' },
	]);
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
