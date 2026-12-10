import type {
	AssistantMessage,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import type { ReplyEvent, ViewPort } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { bind_model } from '../protocol.ts';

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
	id: string,
	name: string,
	args: ToolCall['arguments'],
): ToolCall => ({ type: 'toolCall', id, name, arguments: args });

const asking = (...calls: ToolCall[]): AssistantMessage => ({
	...answer,
	stopReason: 'toolUse',
	content: calls,
});

async function run(calls: ToolCall[], views?: ViewPort) {
	const requests: Context[] = [];
	const events: ReplyEvent[] = [];

	const model = bind_model(async (build) => {
		requests.push(build(info));

		return requests.length === 1 ? asking(...calls) : answer;
	});

	await model.reply({
		messages: [],
		signal: new AbortController().signal,
		on_event: (event) => events.push(event),
		views,
	});

	const results = (requests[1]?.messages ?? [])
		.filter((m) => m.role === 'toolResult')
		.map((m) => [
			m.isError,
			m.content[0].type === 'text' ? m.content[0].text : '',
		]);

	return { requests, events, results };
}

function port() {
	const log: string[] = [];

	const views: ViewPort = {
		async create(name, template, script) {
			log.push(`${name}|${template}|${script}`);

			if (template.includes('globalThis'))
				return 'Template rejected; nothing was shown.';

			if (name === 'boom') throw new Error('This reply has ended.');

			return `Showing view "${name}" in your reply.`;
		},
	};

	return { views, log };
}

const args = {
	name: 'Lines',
	template: '<Text>{data.n}</Text>',
	script: 'return {n: 1}',
};

test('create_view is offered only with views, with the views prompt', async () => {
	const none = await run([call('a', 'create_view', args)]);
	expect(none.requests[0].tools).toBeUndefined();
	expect(none.requests[0].systemPrompt).not.toContain('create_view');
	const { views } = port();
	const offered = await run([call('a', 'create_view', args)], views);
	expect(offered.requests[0].tools!.map((t) => t.name)).toEqual([
		'create_view',
	]);
	const prompt = offered.requests[0].systemPrompt!;

	for (const part of [
		'create_view',
		'Progress(value, max, label)',
		'{#each list as item, i (key)}',
		'toFixed',
		'Example:',
	])
		expect(prompt).toContain(part);
});

test('create_view runs through the port; a rejection is a tool error', async () => {
	const { views, log } = port();

	const { results, events } = await run(
		[
			call('1', 'create_view', args),
			call('2', 'create_view', {
				...args,
				template: '<Text>{globalThis}</Text>',
			}),
			call('3', 'create_view', { ...args, name: 'boom' }),
		],
		views,
	);

	expect(log).toHaveLength(3);
	expect(results).toEqual([
		[false, 'Showing view "Lines" in your reply.'],
		[true, 'Template rejected; nothing was shown.'],
		[true, 'This reply has ended.'],
	]);
	expect(
		events.filter((e) => e.type === 'tool_start').map((e) => e.name),
	).toEqual(['create_view', 'create_view', 'create_view']);
});

test('invalid create_view arguments never reach the port', async () => {
	const { views, log } = port();

	const bad = [
		{ name: 'Lines', template: 'x' },
		{ ...args, extra: 1 },
		{ ...args, name: '' },
		{ ...args, name: 'x'.repeat(65) },
		{ ...args, template: 5 },
		{ ...args, template: 'x'.repeat(8193) },
		{ ...args, script: ' ' },
		{ ...args, script: 'x'.repeat(16_385) },
		{ ...args, script: 'return 1\0' },
	];

	const { results } = await run(
		bad.map((a, i) => call(String(i), 'create_view', a)),
		views,
	);

	expect(log).toEqual([]);
	expect(results.every(([is_error]) => is_error)).toBe(true);
	expect(results[0][1]).toStartWith('Invalid create_view arguments');
	// Each message names the field to change.
	expect(results.map(([, text]) => text)).toEqual([
		expect.stringContaining('script is required'),
		expect.stringContaining('unknown argument "extra"'),
		expect.stringContaining('name is empty'),
		expect.stringContaining('name is 65 characters'),
		expect.stringContaining('template is required'),
		expect.stringContaining('template is 8193 bytes'),
		expect.stringContaining('script is empty'),
		expect.stringContaining('script is 16385 characters'),
		expect.stringContaining('script contains a NUL'),
	]);
});
