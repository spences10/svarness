import { expect, test } from 'bun:test';
import type { AssistantMessage, AssistantMessageEvent, Context, ToolCall } from '@earendil-works/pi-ai';
import { bind_model, consume_stream } from '../src/protocol';
import { createLiveModel } from '../src/index';

const model_info = { api: 'openai-responses', provider: 'openai', id: 'test' } as const;
const answer: AssistantMessage = {
	role: 'assistant', api: model_info.api, provider: model_info.provider, model: model_info.id,
	content: [{ type: 'text', text: 'Hello!' }], stopReason: 'stop', timestamp: 0,
	usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
};
const call: ToolCall = { type: 'toolCall', id: '1', name: 'request_edit', arguments: { instruction: 'Fix the typo.' } };
const signal = new AbortController().signal;
const ignore = () => {};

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
	const model = bind_model(async (build, choice, request_signal, on_text) => {
		request = build(model_info);
		expect(choice).toBe('auto');
		expect(request_signal).toBe(signal);
		return consume_stream(events(), request_signal, on_text);
	});
	const history = [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hello' }, { role: 'user', text: 'Again?' }] as const;
	expect(await model.reply(history, undefined, delta => output.push(delta), signal)).toEqual({ kind: 'answer' });
	expect(request?.messages.map(({ role, content }) => [role, content])).toEqual([
		['user', 'Hi'], ['assistant', [{ type: 'text', text: 'Hello' }]], ['user', 'Again?'],
	]);
	expect(request?.tools).toBeUndefined();
	expect(output).toEqual(['Hello', '!']);
});

test('selected target offers only optional request_edit; proposing forces a separate tool', async () => {
	const requests: [string, Context][] = [];
	const model = bind_model(async (build, choice) => {
		requests.push([choice, build(model_info)]);
		return { ...answer, stopReason: 'toolUse', content: [choice === 'auto' ? call : {
			...call, name: 'propose_edit', arguments: { after: 'fixed', summary: 'Fixed typo' },
		}] };
	});
	expect(await model.reply([], 'notes.md', ignore, signal)).toEqual({ kind: 'edit', instruction: 'Fix the typo.' });
	expect(await model.propose({ path: 'notes.md', before: 'typo', instruction: 'Fix the typo.' }, signal))
		.toEqual({ after: 'fixed', summary: 'Fixed typo' });
	const [[chat_choice, chat], [edit_choice, edit]] = requests;
	expect(chat_choice).toBe('auto');
	expect(chat.systemPrompt).toContain('notes.md');
	expect(chat.tools?.map(tool => tool.name)).toEqual(['request_edit']);
	expect(chat.tools?.[0].parameters).toMatchObject({ required: ['instruction'], additionalProperties: false });
	expect(edit_choice).toBe('propose_edit');
	expect(edit.tools?.map(tool => tool.name)).toEqual(['propose_edit']);
});

test('never accepts an unsolicited, malformed, multiple or incomplete edit request', async () => {
	const invalid: [string | undefined, AssistantMessage['stopReason'], ToolCall[]][] = [
		[undefined, 'toolUse', [call]], ['file', 'toolUse', []], ['file', 'toolUse', [call, call]],
		['file', 'toolUse', [{ ...call, name: 'propose_edit' }]], ['file', 'toolUse', [{ ...call, argumentsError: 'private' }]],
		['file', 'toolUse', [{ ...call, arguments: {} }]], ['file', 'toolUse', [{ ...call, arguments: { instruction: true } }]],
		['file', 'toolUse', [{ ...call, arguments: { instruction: '  ' } }]],
		['file', 'toolUse', [{ ...call, arguments: { ...call.arguments, command: 'different' } }]],
		['file', 'stop', [call]], ['file', 'error', [call]], ['file', 'aborted', [call]], ['file', 'length', [call]],
	];
	for (const [target, stop_reason, content] of invalid) {
		const model = bind_model(async () => ({ ...answer, stopReason: stop_reason, content }));
		await expect(model.reply([], target, ignore, signal)).rejects.toThrow();
	}
});

test('does not expose transport exceptions and preserves aborts before or during streaming', async () => {
	const failing = bind_model(async () => { throw new Error('sensitive provider detail'); });
	await expect(failing.reply([], undefined, ignore, signal)).rejects.toThrow(/^OpenAI request failed\.[^.]+\.$/);
	const reason = new Error('Cancelled');
	expect(await createLiveModel().reply([], undefined, ignore, AbortSignal.abort(reason)).catch(error => error)).toBe(reason);
	const controller = new AbortController();
	async function* events(): AsyncGenerator<AssistantMessageEvent> {
		yield { type: 'text_delta', delta: 'first', partial: answer, contentIndex: 0 };
		yield { type: 'text_delta', delta: 'late', partial: answer, contentIndex: 0 };
	}
	const interrupted = bind_model(async (_, __, request_signal, on_text) => consume_stream(events(), request_signal, on_text));
	const output: string[] = [];
	expect(await interrupted.reply([], undefined, delta => { output.push(delta); controller.abort(reason); }, controller.signal)
		.catch(error => error)).toBe(reason);
	expect(output).toEqual(['first']);
});
