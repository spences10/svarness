import type {
	AssistantMessage,
	AssistantMessageEvent,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import type { WorkspaceTools } from '@sth/core';
import { expect, test } from 'bun:test';
import { rejects } from 'node:assert/strict';
import { createLiveModel } from '../src/index';
import { bind_model, consume_stream } from '../src/protocol';

const model_info = {
	api: 'openai-responses',
	provider: 'openai',
	id: 'test',
} as const;
const answer: AssistantMessage = {
	role: 'assistant',
	api: model_info.api,
	provider: model_info.provider,
	model: model_info.id,
	content: [{ type: 'text', text: 'Hello!' }],
	stopReason: 'stop',
	timestamp: 0,
	usage: {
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
	},
};
const call: ToolCall = {
	type: 'toolCall',
	id: '1',
	name: 'request_edit',
	arguments: { instruction: 'Fix the typo.' },
};
const signal = new AbortController().signal;
const ignore = () => {};

function tool_call(
	id: string,
	name: string,
	args: ToolCall['arguments'],
): ToolCall {
	return { type: 'toolCall', id, name, arguments: args };
}
function asking(...calls: ToolCall[]): AssistantMessage {
	return { ...answer, stopReason: 'toolUse', content: calls };
}
function fixture(): WorkspaceTools {
	return {
		async read(path) {
			if (path === 'README.md')
				return '# Widget\nAn offline fixture.';
			throw new Error('private disk error');
		},
		async list() {
			return 'README.md';
		},
		async codemode() {
			return '2';
		},
	};
}

test('replays chat roles in order and delivers only text deltas before the answer completes', async () => {
	const output: string[] = [];
	let request: Context | undefined;
	async function* events(): AsyncGenerator<AssistantMessageEvent> {
		const update = { contentIndex: 0, partial: answer };
		yield { type: 'thinking_delta', delta: 'private', ...update };
		yield { type: 'text_delta', delta: 'Hello', ...update };
		expect(output).toEqual(['Hello']);
		yield { type: 'toolcall_delta', delta: 'private', ...update };
		yield { type: 'text_delta', delta: '!', ...update };
		yield { type: 'text_end', content: 'Hello!', ...update };
		yield { type: 'done', reason: 'stop', message: answer };
	}
	const model = bind_model(
		async (build, choice, request_signal, on_text) => {
			request = build(model_info);
			expect(choice).toBe('auto');
			expect(request_signal).toBe(signal);
			return consume_stream(events(), request_signal, on_text);
		},
	);
	const history = [
		{ role: 'user', text: 'Hi' },
		{ role: 'assistant', text: 'Hello' },
		{ role: 'user', text: 'Again?' },
	] as const;
	expect(
		await model.reply(
			history,
			undefined,
			(delta) => output.push(delta),
			signal,
		),
	).toEqual({ kind: 'answer' });
	expect(
		request?.messages.map(({ role, content }) => [role, content]),
	).toEqual([
		['user', 'Hi'],
		['assistant', [{ type: 'text', text: 'Hello' }]],
		['user', 'Again?'],
	]);
	expect(request?.tools).toBeUndefined();
	expect(output).toEqual(['Hello', '!']);
});

test('chat can propose a new file without a target; no direct writes or mixed proposals', async () => {
	const proposal = tool_call('create', 'propose_create_file', {
		path: 'notes.txt',
		contents: '',
	});
	const model = bind_model(async (build) => {
		expect(
			build(model_info).tools?.some((t) => t.name === proposal.name),
		).toBe(true);
		return asking(proposal);
	}, fixture());
	expect(
		await model.reply([], undefined, ignore, signal, ignore, true),
	).toEqual({ kind: 'create', path: 'notes.txt', contents: '' });
	for (const response of [
		asking(proposal, call),
		asking({ ...proposal, arguments: { path: 'notes.txt' } }),
	]) {
		await rejects(
			bind_model(async () => response).reply(
				[],
				undefined,
				ignore,
				signal,
				ignore,
				true,
			),
			/Invalid create/,
		);
	}
	await rejects(
		bind_model(async () => asking(proposal)).reply(
			[],
			undefined,
			ignore,
			signal,
		),
		/Invalid create/,
	);
});

test('selected target offers only optional request_edit; proposing forces a separate tool', async () => {
	const requests: [string, Context][] = [];
	const model = bind_model(async (build, choice) => {
		requests.push([choice, build(model_info)]);
		return {
			...answer,
			stopReason: 'toolUse',
			content: [
				choice === 'auto'
					? call
					: {
							...call,
							name: 'propose_edit',
							arguments: { after: 'fixed', summary: 'Fixed typo' },
						},
			],
		};
	});
	expect(await model.reply([], 'notes.md', ignore, signal)).toEqual({
		kind: 'edit',
		instruction: 'Fix the typo.',
	});
	expect(
		await model.propose(
			{
				path: 'notes.md',
				before: 'typo',
				instruction: 'Fix the typo.',
			},
			signal,
		),
	).toEqual({ after: 'fixed', summary: 'Fixed typo' });
	const [[chat_choice, chat], [edit_choice, edit]] = requests;
	expect(chat_choice).toBe('auto');
	expect(chat.systemPrompt).toContain('notes.md');
	expect(chat.tools?.map((tool) => tool.name)).toEqual([
		'request_edit',
	]);
	expect(chat.tools?.[0].parameters).toMatchObject({
		required: ['instruction'],
		additionalProperties: false,
	});
	expect(edit_choice).toBe('propose_edit');
	expect(edit.tools?.map((tool) => tool.name)).toEqual([
		'propose_edit',
	]);
});

test('never accepts an unsolicited, malformed, multiple or incomplete edit request', async () => {
	const invalid: [
		string | undefined,
		AssistantMessage['stopReason'],
		ToolCall[],
	][] = [
		[undefined, 'toolUse', [call]],
		['file', 'toolUse', []],
		['file', 'toolUse', [call, call]],
		['file', 'toolUse', [{ ...call, name: 'propose_edit' }]],
		['file', 'toolUse', [{ ...call, argumentsError: 'private' }]],
		['file', 'toolUse', [{ ...call, arguments: {} }]],
		[
			'file',
			'toolUse',
			[{ ...call, arguments: { instruction: true } }],
		],
		[
			'file',
			'toolUse',
			[{ ...call, arguments: { instruction: '  ' } }],
		],
		[
			'file',
			'toolUse',
			[
				{
					...call,
					arguments: { ...call.arguments, command: 'different' },
				},
			],
		],
		['file', 'stop', [call]],
		['file', 'error', [call]],
		['file', 'aborted', [call]],
		['file', 'length', [call]],
	];
	for (const [target, stop_reason, content] of invalid) {
		const model = bind_model(async () => ({
			...answer,
			stopReason: stop_reason,
			content,
		}));
		await rejects(model.reply([], target, ignore, signal));
	}
});

test('does not expose transport exceptions and preserves aborts before or during streaming', async () => {
	const failing = bind_model(async () => {
		throw new Error('sensitive provider detail');
	});
	await rejects(failing.reply([], undefined, ignore, signal), {
		message: /^OpenAI request failed\.[^.]+\.$/,
	});
	const reason = new Error('Cancelled');
	expect(
		await createLiveModel()
			.reply([], undefined, ignore, AbortSignal.abort(reason))
			.catch((error) => error),
	).toBe(reason);
	const controller = new AbortController();
	async function* events(): AsyncGenerator<AssistantMessageEvent> {
		yield {
			type: 'text_delta',
			delta: 'first',
			partial: answer,
			contentIndex: 0,
		};
		yield {
			type: 'text_delta',
			delta: 'late',
			partial: answer,
			contentIndex: 0,
		};
	}
	const interrupted = bind_model(
		async (_, __, request_signal, on_text) =>
			consume_stream(events(), request_signal, on_text),
	);
	const output: string[] = [];
	expect(
		await interrupted
			.reply(
				[],
				undefined,
				(delta) => {
					output.push(delta);
					controller.abort(reason);
				},
				controller.signal,
			)
			.catch((error) => error),
	).toBe(reason);
	expect(output).toEqual(['first']);
});

for (const info of [
	model_info,
	{
		api: 'openai-codex-responses',
		provider: 'openai-codex',
		id: 'test-codex',
	} as const,
]) {
	test(`workspace tools continue a README chat with native ${info.api} messages, no target`, async () => {
		const requests: Context[] = [],
			status: string[] = [],
			output: string[] = [];
		const list = asking(tool_call('a', 'list', { path: '.' }));
		const code =
			"return (await tools.read({path:'README.md'})).split('\\n').length";
		const read = asking(
			tool_call('b', 'read', { path: 'README.md' }),
			tool_call('c', 'codemode', { code }),
		);
		for (const message of [list, read]) {
			Object.assign(message, {
				api: info.api,
				provider: info.provider,
				model: info.id,
				responseId: 'native-' + message.content.length,
			});
			message.content.unshift({
				type: 'thinking',
				thinking: '',
				thinkingSignature: 'opaque-signature',
			});
		}
		const files = fixture();
		const model = bind_model(
			async (build, choice, received, stream) => {
				const ctx = build(info);
				requests.push(ctx);
				expect(choice).toBe('auto');
				expect(received).toBe(signal);
				if (requests.length === 1) return list;
				if (requests.length === 2) return read;
				const result = ctx.messages.at(-2);
				if (
					result?.role !== 'toolResult' ||
					result.content[0].type !== 'text'
				)
					throw new Error('Expected README result');
				const markdown = result.content[0].text + '\n\n**Lines:** 2';
				stream?.(markdown);
				return {
					...answer,
					content: [{ type: 'text', text: markdown }],
				};
			},
			{
				...files,
				async codemode(input, received) {
					expect(input).toBe(code);
					expect(received).toBe(signal);
					return files.codemode(input, received);
				},
			},
		);
		const history = [
			{
				role: 'user',
				text: 'Summarise the README and count its lines.',
			},
		] as const;
		expect(
			await model.reply(
				history,
				undefined,
				(t) => output.push(t),
				signal,
				(t) => status.push(t),
			),
		).toEqual({ kind: 'answer' });
		expect(status).toEqual(['list', 'read', 'codemode']);
		expect(output.join('')).toBe(
			'# Widget\nAn offline fixture.\n\n**Lines:** 2',
		);
		const [first, second, third] = requests;
		expect(first.tools?.map((t) => t.name)).toEqual([
			'read',
			'list',
			'codemode',
		]);
		expect(second.tools).toEqual(first.tools);
		expect(third.systemPrompt).toBe(first.systemPrompt);
		expect(second.messages[0]).toBe(first.messages[0]);
		expect(second.messages[1]).toBe(list);
		expect(second.messages[2]).toMatchObject({
			role: 'toolResult',
			toolCallId: 'a',
			toolName: 'list',
			isError: false,
			content: [{ type: 'text', text: 'README.md' }],
		});
		expect(third.messages.slice(0, 3)).toEqual(second.messages);
		expect(third.messages[3]).toBe(read);
		expect(third.messages.slice(4)).toMatchObject([
			{
				role: 'toolResult',
				toolCallId: 'b',
				toolName: 'read',
				isError: false,
				content: [{ text: '# Widget\nAn offline fixture.' }],
			},
			{
				role: 'toolResult',
				toolCallId: 'c',
				toolName: 'codemode',
				isError: false,
				content: [{ text: '2' }],
			},
		]);
	});
}

test('bad arguments, unsupported operations, oversized results and thrown failures are safe tool results', async () => {
	const inputs: string[] = [],
		requests: Context[] = [];
	const cases = [
		{
			...tool_call('1', 'read', { path: 'file' }),
			argumentsError: 'sensitive malformed JSON',
		},
		tool_call('2', 'read', { path: 'file', extra: true }),
		tool_call('3', 'codemode', { code: 'x'.repeat(16_385) }),
		tool_call('4', 'list', { path: true }),
		tool_call('5', 'codemode', { code: '  ' }),
		tool_call('6', 'constructor', {}),
		tool_call('7', 'read', { path: 'broken' }),
		tool_call('8', 'read', { path: 'large' }),
	];
	const model = bind_model(
		async (build, _, __, stream) => {
			requests.push(build(model_info));
			if (requests.length === 1) return asking(...cases);
			stream?.('Could not read it.');
			return {
				...answer,
				content: [{ type: 'text', text: 'Could not read it.' }],
			};
		},
		{
			...fixture(),
			async read(path) {
				inputs.push(path);
				if (path === 'large') return 'X'.repeat(32_769);
				throw new Error('secret-fixture-not-for-provider');
			},
		},
	);
	const output: string[] = [];
	expect(
		await model.reply([], undefined, (t) => output.push(t), signal),
	).toEqual({ kind: 'answer' });
	expect(inputs).toEqual(['broken', 'large']);
	expect(output).toEqual(['Could not read it.']);
	const results = requests[1].messages.filter(
		(m) => m.role === 'toolResult',
	);
	expect(
		results.map((m) => [m.toolCallId, m.toolName, m.isError]),
	).toEqual(cases.map((c) => [c.id, c.name, true]));
	expect(JSON.stringify(results)).not.toMatch(
		/secret-fixture|sensitive malformed|Error:|\\n {4}at |XXXXXXXX/,
	);
});

test('bounds rounds and calls and rejects ambiguous IDs before executing a batch', async () => {
	let count = 0,
		requests = 0;
	const files = {
		...fixture(),
		async list() {
			count++;
			return 'file';
		},
	};
	const next = (id: string) => tool_call(id, 'list', { path: '.' });
	const loop = bind_model(
		async () => asking(next(String(++requests))),
		files,
	);
	await rejects(loop.reply([], undefined, ignore, signal), {
		message: /round limit/,
	});
	expect(count).toBe(4);
	for (const batch of [
		Array.from({ length: 9 }, (_, i) => next(String(i))),
		[next('a'), next('a')],
		[next('')],
	]) {
		const model = bind_model(async () => asking(...batch), files);
		await rejects(model.reply([], undefined, ignore, signal));
		expect(count).toBe(4);
	}
});

test('cancellation during a tool prevents remaining tools and another provider request', async () => {
	const controller = new AbortController(),
		reason = new Error('cancelled');
	let requests = 0,
		reads = 0;
	const model = bind_model(
		async () => {
			requests++;
			return asking(
				tool_call('1', 'list', { path: '.' }),
				tool_call('2', 'read', { path: 'file' }),
			);
		},
		{
			...fixture(),
			async list(_, received) {
				expect(received).toBe(controller.signal);
				controller.abort(reason);
				return 'late';
			},
			async read() {
				reads++;
				return 'late';
			},
		},
	);
	expect(
		await model
			.reply([], undefined, ignore, controller.signal)
			.catch((error) => error),
	).toBe(reason);
	expect(requests).toBe(1);
	expect(reads).toBe(0);
});

test('workspace reads can precede a selected edit; tools cannot select, propose or write a target', async () => {
	const requests: Context[] = [];
	const model = bind_model(async (build) => {
		requests.push(build(model_info));
		return requests.length === 1
			? asking(tool_call('read-1', 'read', { path: 'README.md' }))
			: asking(call);
	}, fixture());
	expect(await model.reply([], 'README.md', ignore, signal)).toEqual({
		kind: 'edit',
		instruction: 'Fix the typo.',
	});
	expect(
		requests.every(
			(ctx) =>
				ctx.tools?.map((t) => t.name).join(',') ===
				'read,list,codemode,request_edit',
		),
	).toBe(true);
	await rejects(model.reply([], undefined, ignore, signal), {
		message: /Invalid edit/,
	});
	const mixed = bind_model(
		async () =>
			asking(call, tool_call('other', 'read', { path: 'file' })),
		fixture(),
	);
	await rejects(mixed.reply([], 'README.md', ignore, signal), {
		message: /Invalid edit/,
	});
});
