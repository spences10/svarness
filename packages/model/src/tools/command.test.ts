import type {
	AssistantMessage,
	Context,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type {
	CommandRequest,
	ContextStore,
	ReplyInput,
} from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { bind_model } from '../protocol.ts';

const model_info = {
	api: 'openai-responses',
	provider: 'openai',
	id: 'test',
} as const;

const usage: AssistantMessage['usage'] = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		total: 0,
	},
};

const answer: AssistantMessage = {
	role: 'assistant',
	api: model_info.api,
	provider: model_info.provider,
	model: model_info.id,
	content: [{ type: 'text', text: 'Done.' }],
	stopReason: 'stop',
	timestamp: 0,
	usage,
};

const call = (id: string, args: ToolCall['arguments']): ToolCall => ({
	type: 'toolCall',
	id,
	name: 'run_command',
	arguments: args,
});

async function run(
	calls: ToolCall[],
	overrides: Partial<ReplyInput> = {},
) {
	const requests: Context[] = [];

	const model = bind_model(async (build) => {
		requests.push(build(model_info));

		return requests.length === 1 && calls.length
			? { ...answer, stopReason: 'toolUse', content: calls }
			: answer;
	});

	await model.reply({
		messages: [],
		signal: new AbortController().signal,
		on_event: () => {},
		...overrides,
	});

	const results = (requests[1]?.messages ?? []).filter(
		(m): m is ToolResultMessage => m.role === 'toolResult',
	);

	return {
		requests,
		results: results.map((m) => ({
			error: m.isError,
			text: m.content[0].type === 'text' ? m.content[0].text : '',
		})),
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

test('large output goes to the context sidecar with a receipt', async () => {
	const captured: string[] = [];

	const context: ContextStore = {
		capture({ text }) {
			captured.push(text);

			return { id: 'src-1', bytes: text.length, lines: 1, chunks: 3 };
		},
		search: () => [],
		get: () => [],
	};

	const big = 'Exit code 0.\n\n' + 'x'.repeat(40_000);

	const { results } = await run([call('1', { command: 'cat big' })], {
		context,
		on_command: async () => ({ text: big, is_error: false }),
	});

	expect(captured).toEqual([big]);
	expect(results[0].error).toBe(false);
	expect(results[0].text).toContain('stored as context source src-1');
});

test('without a sidecar, large output keeps the full output path and its end', async () => {
	const note = 'Exit code 1.\nFull output: /tmp/example.log\n';
	const big = note + 'x'.repeat(40_000) + 'THE END';

	const { results } = await run([call('1', { command: 'cat big' })], {
		on_command: async () => ({ text: big, is_error: true }),
	});

	expect(results[0].error).toBe(true);
	expect(results[0].text.length).toBeLessThanOrEqual(16_384);
	expect(results[0].text.startsWith(note)).toBe(true);
	expect(results[0].text).toContain('[output omitted]');
	expect(results[0].text.endsWith('THE END')).toBe(true);
});
