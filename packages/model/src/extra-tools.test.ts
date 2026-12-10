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
import { expect, test } from 'vite-plus/test';
import { bind_model } from './protocol.ts';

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

const scripted: ExtraTool = {
	...echo,
	name: 'mcp__docs__find',
	codemode: 'only',
	group: { name: 'mcp__docs', summary: 'Search the docs.' },
};

// Workspace tools whose codemode runs each script tool once and reports
// the names and results, lower-cased as a script could, which the mask of
// the script's output would not catch.
const running_scripts = (secret = ''): WorkspaceTools => ({
	read: async () => '',
	list: async () => '',
	codemode: async (_code, signal, extra = []) =>
		JSON.stringify(
			await Promise.all(
				extra.map(async (tool) => [
					tool.name,
					(await tool.run({ text: 'x' }, signal)).text.toLowerCase(),
				]),
			),
		),
	mask: () =>
		secret
			? (text) => ({
					text: text.split(secret).join('[masked]'),
					count: text.split(secret).length - 1,
				})
			: undefined,
});

test('a codemode-only tool is not declared, cannot be called directly, and its group is in the system prompt', async () => {
	const { requests, results } = await run(
		[call('mcp__docs__find', { text: 'hi' })],
		[echo, scripted],
		running_scripts(),
	);

	expect(requests[0].tools?.map((t) => t.name)).not.toContain(
		'mcp__docs__find',
	);
	expect(results[0][0]).toBe(true);
	expect(requests[0].systemPrompt).toContain(
		'- mcp__docs: Search the docs.',
	);
});

test('a declared tool with a group summary has it in the system prompt once, and a codemode group is not listed twice', async () => {
	const declared = (name: string, summary: string): ExtraTool => ({
		...echo,
		name: `mcp__mail__${name}`,
		codemode: 'also',
		group: { name: 'mcp__mail', summary },
	});

	const { requests } = await run(
		[call('echo', { text: 'hi' })],
		[
			echo,
			declared('send', 'Sends mail.'),
			declared('read', 'Sends mail.'),
			{
				...declared('quiet', ''),
				group: { name: 'mcp__quiet', summary: '' },
			},
			scripted,
			{
				...declared('find', 'Search the docs.'),
				group: scripted.group,
			},
		],
		running_scripts(),
	);

	const prompt = requests[0].systemPrompt ?? '';

	expect(prompt.split('- mcp__mail: Sends mail.')).toHaveLength(2);
	expect(prompt).not.toContain('- mcp__quiet');
	expect(prompt.split('- mcp__docs: Search the docs.')).toHaveLength(
		2,
	);
	expect(prompt).toContain(
		'These tool groups are declared to you; what each is for:',
	);
});

test('codemode gets the tools scripts may call, and their results are masked first', async () => {
	const direct: ExtraTool = {
		...echo,
		name: 'both',
		codemode: 'also',
	};

	const leaky: ExtraTool = {
		...scripted,
		run: async () => ({ text: 'key SECRET' }),
	};

	const { results } = await run(
		[call('codemode', { code: 'return 1' })],
		[echo, direct, leaky],
		running_scripts('SECRET'),
	);

	expect(results).toEqual([
		[
			false,
			JSON.stringify([
				['both', 'echo "x"'],
				['mcp__docs__find', 'key [masked]'],
			]),
		],
	]);
});

test('codemode gets the very tools the reply was given, so the review they carry applies to script calls', async () => {
	const given: ExtraTool[] = [{ ...scripted }];
	let passed: readonly ExtraTool[] = [];

	const tools: WorkspaceTools = {
		...running_scripts(),
		codemode: async (_code, _signal, extra = []) => {
			passed = extra;

			return '';
		},
	};

	await run([call('codemode', { code: 'return 1' })], given, tools);
	expect(passed[0]).toBe(given[0]);
});
