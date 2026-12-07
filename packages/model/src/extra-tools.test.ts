import type {
	AssistantMessage,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import {
	mask_marker,
	type ExtraTool,
	type ReplyEvent,
	type WorkspaceTools,
} from '@svarness/core';
import { expect, test } from 'bun:test';
import { bind_model } from './protocol';

const info = {
	api: 'openai-responses',
	provider: 'openai',
	id: 'test',
} as const;

const usage = {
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
	api: info.api,
	provider: info.provider,
	model: info.id,
	content: [{ type: 'text', text: 'Done.' }],
	stopReason: 'stop',
	timestamp: 0,
	usage,
};

const call = (
	name: string,
	args: ToolCall['arguments'],
): ToolCall => ({
	type: 'toolCall',
	id: 'c1',
	name,
	arguments: args,
});

const echo: ExtraTool = {
	name: 'echo',
	description: 'Sends back what it was given.',
	parameters: {
		type: 'object',
		properties: { text: { type: 'string' } },
		required: ['text'],
	},
	async run(args) {
		if (args.text === 'boom') throw new Error('It broke.');

		return { text: `echo ${JSON.stringify(args.text)}` };
	},
};

async function run(
	calls: ToolCall[],
	extra_tools?: ExtraTool[],
	tools?: WorkspaceTools,
) {
	const requests: Context[] = [];
	const events: ReplyEvent[] = [];

	const model = bind_model(async (build) => {
		requests.push(build(info));

		return requests.length === 1
			? { ...answer, stopReason: 'toolUse', content: calls }
			: answer;
	}, tools);

	await model.reply({
		messages: [],
		signal: new AbortController().signal,
		on_event: (event) => events.push(event),
		extra_tools,
	});

	const results = (requests[1]?.messages ?? [])
		.filter((m) => m.role === 'toolResult')
		.map((m) => [
			m.isError,
			m.content[0].type === 'text' ? m.content[0].text : '',
		]);

	return { requests, events, results };
}

test('an extension tool is offered with its description and runs its calls', async () => {
	const { requests, results, events } = await run(
		[call('echo', { text: 'hi' })],
		[echo],
	);

	expect(requests[0].tools?.map((t) => t.name)).toEqual(['echo']);
	expect(requests[0].tools?.[0].description).toBe(echo.description);
	expect(results).toEqual([[false, 'echo "hi"']]);
	expect(events.some((e) => e.type === 'tool_start')).toBe(true);
});

test('a failing extension tool reports its message, and none is offered without any', async () => {
	const failed = await run([call('echo', { text: 'boom' })], [echo]);

	expect(failed.results).toEqual([[true, 'It broke.']]);

	const none = await run([call('echo', { text: 'hi' })]);

	expect(none.requests[0].tools).toBeUndefined();
	expect(none.results[0][0]).toBe(true);
});

test('an extension tool cannot take the name of a built-in one', async () => {
	const tools: WorkspaceTools = {
		read: async () => 'file text',
		list: async () => '',
		codemode: async () => '',
	};

	const { requests, results } = await run(
		[call('read', { path: 'a' })],
		[{ ...echo, name: 'read' }],
		tools,
	);

	expect(
		requests[0].tools?.filter((t) => t.name === 'read'),
	).toHaveLength(1);
	expect(results).toEqual([[false, 'file text']]);
});

test('a secret in an extension tool result comes back masked', async () => {
	const secret = 'SECRET-VALUE';
	const marker = mask_marker('Known Secret');

	const leaky: ExtraTool = {
		...echo,
		name: 'leaky',
		run: async () => ({ text: `token ${secret}` }),
	};

	const tools: WorkspaceTools = {
		read: async () => '',
		list: async () => '',
		codemode: async () => '',
		mask: () => (text) => ({
			text: text.split(secret).join(marker),
			count: text.split(secret).length - 1,
		}),
	};

	const { results } = await run([call('leaky', {})], [leaky], tools);

	expect(results).toEqual([[false, `token ${marker}`]]);
});

test('an extension tool image reaches the model, and an oversized one is left out', async () => {
	const shot: ExtraTool = {
		...echo,
		name: 'shot',
		async run(args) {
			return {
				text: args.text === 'only' ? '' : 'a picture',
				images: [
					{ data: 'abc', mime: 'image/png' },
					{ data: 'x'.repeat(7_000_001), mime: 'image/png' },
				],
			};
		},
	};

	const { requests } = await run(
		[call('shot', { text: 'hi' })],
		[shot],
	);

	const [result] = (requests[1]?.messages ?? []).filter(
		(m) => m.role === 'toolResult',
	);

	expect(result?.content).toEqual([
		{ type: 'text', text: 'a picture\n[1 image too large to send]' },
		{ type: 'image', data: 'abc', mimeType: 'image/png' },
	]);

	const only = await run([call('shot', { text: 'only' })], [shot]);

	const [bare] = (only.requests[1]?.messages ?? []).filter(
		(m) => m.role === 'toolResult',
	);

	expect(bare?.content[0]).toEqual({
		type: 'text',
		text: '\n[1 image too large to send]',
	});
});
