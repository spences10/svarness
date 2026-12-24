import type { ToolCall } from '@earendil-works/pi-ai';
import type {
	CommandRequest,
	ContextStore,
	ReplyInput,
} from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { tool_call, tool_reply } from '../test/tool-reply.ts';

const call = (id: string, args: ToolCall['arguments']) =>
	tool_call(id, 'run_command', args);

async function run(
	calls: ToolCall[],
	ports: Pick<ReplyInput, 'on_command' | 'context' | 'hooks'> = {},
) {
	const { requests, events, results } = await tool_reply('Done.', {
		calls,
		...ports,
	});

	return {
		requests,
		events,
		results: results.map(([error, text]) => ({ error, text })),
	};
}

test('run_command is offered only with a command port, and says nothing of review or rules', async () => {
	const none = await run([]);

	expect(none.requests[0].tools ?? []).toEqual([]);

	const offered = await run([], {
		on_command: async () => ({ text: '', is_error: false }),
	});

	const tool = offered.requests[0].tools!.find(
		(t) => t.name === 'run_command',
	)!;

	expect(tool.description).toContain('bash -c');
	expect(tool.description).not.toMatch(
		/review|approv|edit mode|policy|rule|denylist/i,
	);
	expect(offered.requests[0].systemPrompt).toContain('run_command');
	expect(offered.requests[0].systemPrompt).not.toMatch(/declined/);
});

test('long commands have no default timeout and explicit timeouts can exceed ten minutes', async () => {
	const seen: CommandRequest[] = [];
	const long = 'echo ' + 'x'.repeat(20_000);

	const { results } = await run(
		[
			call('1', { command: long }),
			call('2', { command: 'false', timeout_seconds: 601.5 }),
		],
		{
			async on_command(request) {
				seen.push(request);

				return request.command === 'false'
					? { text: 'Exit code 1.', is_error: true }
					: { text: 'Exit code 0.\n\nok', is_error: false };
			},
		},
	);

	expect(seen).toEqual([
		{ command: long },
		{ command: 'false', timeout_seconds: 601.5 },
	]);
	expect(results).toEqual([
		{ error: false, text: 'Exit code 0.\n\nok' },
		{ error: true, text: 'Exit code 1.' },
	]);
});

test('the tool event keeps the executed exit code when a hook replaces output', async () => {
	const { results, events } = await run(
		[call('1', { command: 'exit 7' })],
		{
			on_command: async () => ({
				text: 'Exit code 7.',
				is_error: true,
				exit_code: 7,
			}),
			hooks: { after: async () => 'masked' },
		},
	);

	const codes = events
		.filter((e) => e.type === 'tool_end')
		.map((e) => e.detail?.exit_code);

	expect(results).toEqual([{ error: true, text: 'masked' }]);
	expect(codes).toEqual([7]);
});

test('empty command strings reach the shell unchanged', async () => {
	const commands: string[] = [];

	await run(
		[call('1', { command: '' }), call('2', { command: '   ' })],
		{
			async on_command({ command }) {
				commands.push(command);

				return { text: 'Exit code 0.', is_error: false };
			},
		},
	);
	expect(commands).toEqual(['', '   ']);
});

test('invalid arguments are refused without running anything', async () => {
	let ran = 0;

	const { results } = await run(
		[
			call('1', { command: 'ls', timeout_seconds: 0 }),
			call('2', { command: 'ls', timeout_seconds: 2_147_484 }),
			call('3', { command: 'ls', cwd: '/' }),
			call('4', {}),
		],
		{
			async on_command() {
				ran++;

				return { text: '', is_error: false };
			},
		},
	);

	expect(ran).toBe(0);
	expect(results.every((r) => r.error)).toBe(true);
	expect(results[0].text).toContain('Invalid run_command arguments');
});

test('output cut without a saved file goes to the context sidecar whole', async () => {
	const captured: string[] = [];

	const context: ContextStore = {
		capture({ text }) {
			captured.push(text);

			return { id: 'src-1', bytes: text.length, lines: 1, chunks: 3 };
		},
		search: () => [],
		get: () => [],
	};

	const { results } = await run(
		[
			call('1', { command: 'cat big' }),
			call('2', { command: 'cat saved' }),
		],
		{
			context,
			on_command: async ({ command }) => ({
				text: 'Exit code 1.\n\nTHE END',
				is_error: true,
				...(command === 'cat big' && { full_output: 'ALL OF IT' }),
			}),
		},
	);

	expect(captured).toEqual(['ALL OF IT']);
	expect(results[0].error).toBe(true);
	expect(results[0].text).toMatch(
		/^Exit code 1\.\n\nTHE END\n\n\[Full output: context source src-1/,
	);
	expect(results[1].text).toBe('Exit code 1.\n\nTHE END');
});
