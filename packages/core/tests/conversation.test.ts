import { expect, mock, test } from 'bun:test';
import type {
	ChatModel,
	ChatReply,
	CheckResult,
	ConversationState,
	EditTarget,
	Model,
	Workspace,
} from '../src';
import { createConversation, createHarness } from '../src';

function fixture() {
	const read = mock<Workspace['read']>(async () => 'before');
	const propose = mock<Model['propose']>(async () => ({
		after: 'after',
		summary: 'Update',
	}));
	const apply = mock<Workspace['apply']>(async () => 'applied');
	const result: CheckResult = {
		command: 'check chosen',
		exitCode: 1,
		output: 'expected 42\n',
	};
	const check = mock<Workspace['check']>(async () => result);
	const harness = createHarness({ propose }, { read, apply, check });
	const target: EditTarget = {
		path: 'chosen.txt',
		command: result.command,
		harness,
	};
	const reply = mock<ChatModel['reply']>(async () => ({
		kind: 'edit',
		instruction: 'Make the change',
	}));
	const conversation = createConversation({ reply }, target);
	return {
		conversation,
		target,
		reply,
		read,
		propose,
		apply,
		check,
		result,
	};
}

test('streams immutable snapshots; follow-up gets the completed transcript plus its user message', async () => {
	const pending = Promise.withResolvers<ChatReply>();
	const reply = mock<ChatModel['reply']>(async () => pending.promise);
	const chat = createConversation({ reply });
	const states: ConversationState[] = [];
	const off = chat.subscribe((s) => states.push(s));
	await chat.send('  ');
	const first = chat.send('Hello');
	const [input, target, stream] = reply.mock.calls[0];
	expect(target).toBeUndefined();
	stream('Hi');
	stream(' there!');
	expect(input).toEqual([{ role: 'user', text: 'Hello' }]);
	expect(states.map((s) => s.messages.at(-1)?.text)).toEqual([
		undefined,
		'',
		'Hi',
		'Hi there!',
	]);
	await chat.send('ignored');
	expect(reply).toHaveBeenCalledTimes(1);
	pending.resolve({ kind: 'answer' });
	await first;
	const history = chat.getState().messages;
	expect(history).toEqual([
		...input,
		{ role: 'assistant', text: 'Hi there!' },
	]);
	off();
	const second = chat.send('Continue');
	stream('late');
	expect(chat.getState().messages.at(-1)?.text).toBe('');
	expect(reply.mock.calls[1][0]).toEqual([
		...history,
		{ role: 'user', text: 'Continue' },
	]);
	await second;
	expect(states).toHaveLength(5);
});

test('an edit without a selected target stays in chat and explains why nothing happened', async () => {
	const { target, read } = fixture();
	const chat = createConversation({
		reply: async () => ({ kind: 'edit', instruction: 'Do it' }),
	});
	const sending = chat.send('please edit');
	chat.setTarget(target); // Cannot change the scope under an in-flight request.
	await sending;
	expect(chat.getState().target).toBeUndefined();
	expect(chat.getState().phase).toBe('idle');
	expect(chat.getState().messages.at(-1)?.text).toMatch(
		/select a target/i,
	);
	expect(read).not.toHaveBeenCalled();
	chat.setTarget(target);
	expect(chat.getState().target).toEqual({
		path: target.path,
		command: target.command,
	});
});

test('structured edit uses only the selected target, waits for review, and retains real check evidence', async () => {
	const {
		conversation,
		target,
		reply,
		read,
		propose,
		apply,
		check,
		result,
	} = fixture();
	const other = fixture().target;
	const draft = Promise.withResolvers<{
		after: string;
		summary: string;
	}>();
	propose.mockReturnValueOnce(draft.promise);
	const redirected = {
		kind: 'edit' as const,
		instruction: 'Shorten',
		path: 'another.txt',
		command: 'untrusted',
	};
	reply.mockImplementationOnce(async (_messages, _path, stream) => {
		stream('I can propose that.');
		return redirected;
	});
	const sending = conversation.send('Update my file');
	await Promise.resolve();
	expect(reply.mock.calls[0][1]).toBe(target.path);
	expect(read).toHaveBeenCalledWith(target.path);
	expect(conversation.getState().edit?.phase).toBe('planning');
	await conversation.approve();
	conversation.decline();
	await conversation.send('busy');
	draft.resolve({ after: 'new', summary: 'Shorter' });
	await sending;
	expect(propose.mock.calls[0][0]).toEqual({
		path: target.path,
		before: 'before',
		instruction: 'Shorten',
	});
	expect(conversation.getState().phase).toBe('editing');
	expect(conversation.getState().edit?.phase).toBe('review');
	conversation.setTarget(other);
	expect(apply).not.toHaveBeenCalled();
	expect(check).not.toHaveBeenCalled();

	const verifying = Promise.withResolvers<CheckResult>();
	check.mockReturnValueOnce(verifying.promise);
	const approval = conversation.approve('');
	expect(conversation.getState().edit?.phase).toBe('applying');
	await conversation.approve('duplicate');
	conversation.decline();
	expect(conversation.getState().edit?.phase).toBe('checking');
	conversation.setTarget(other);
	await conversation.send('still busy');
	verifying.resolve(result);
	await approval;
	expect(reply).toHaveBeenCalledTimes(1);
	expect(apply.mock.calls.map(([p]) => [p.path, p.after])).toEqual([
		[target.path, ''],
	]);
	expect(check).toHaveBeenCalledTimes(1);
	expect(conversation.getState().phase).toBe('idle');
	const evidence = conversation.getState().edit;
	expect(evidence).toMatchObject({ phase: 'checked', result });
	reply.mockResolvedValueOnce({ kind: 'answer' });
	const follow_up = conversation.send('What happened?');
	expect(conversation.getState().edit).toBeUndefined();
	await follow_up;
	expect(reply.mock.calls[1][0][1].text).toMatch(
		/I can propose that\.[\s\S]*chosen\.txt applied[\s\S]*exit code 1/,
	);
	expect(conversation.getState().edit).toBeUndefined();
});

test('tool activity is transient; restoring a transcript cannot replay edits or switch during a turn', async () => {
	const { conversation, reply, read } = fixture();
	const gate = Promise.withResolvers<ChatReply>();
	reply.mockImplementationOnce(
		async (_messages, _path, _stream, _signal, on_tool) => {
			on_tool?.('list');
			return gate.promise;
		},
	);
	const sending = conversation.send('list files');
	expect(conversation.getState().activity).toBe('list');
	expect(() => conversation.restore([])).toThrow('current turn');
	gate.resolve({ kind: 'answer' });
	await sending;
	expect(conversation.getState().activity).toBeUndefined();
	conversation.restore([
		{ role: 'user', text: 'old turn' },
		{ role: 'assistant', text: 'old answer' },
	]);
	expect(conversation.getState().target).toBeUndefined();
	expect(conversation.getState().messages.at(-1)?.text).toBe(
		'old answer',
	);
	expect(reply).toHaveBeenCalledTimes(1);
	expect(read).not.toHaveBeenCalled();
});

test('changing targets clears prior evidence but keeps the outcome in history', async () => {
	const { conversation } = fixture();
	await conversation.send('Edit this');
	await conversation.approve();
	const history = conversation.getState().messages;
	expect(history.at(-1)?.text).toContain('chosen.txt applied');
	conversation.setTarget({
		...fixture().target,
		path: 'another.txt',
	});
	expect(conversation.getState().target?.path).toBe('another.txt');
	expect(conversation.getState().messages).toBe(history);
	expect(conversation.getState().edit).toBeUndefined();
});

for (const decision of ['declined', 'stale', 'error'] as const) {
	test(`records ${decision} once in history, then accepts another edit on the same harness`, async () => {
		const { conversation, reply, apply, check } = fixture();
		await conversation.send('Edit this');
		if (decision === 'declined') {
			conversation.decline();
		} else {
			if (decision === 'stale') apply.mockResolvedValueOnce('stale');
			else
				check.mockRejectedValueOnce(new Error('check unavailable'));
			await conversation.approve();
		}
		expect(conversation.getState().phase).toBe('idle');
		expect(conversation.getState().edit?.phase).toBe(decision);
		expect(check).toHaveBeenCalledTimes(decision === 'error' ? 1 : 0);
		expect(apply).toHaveBeenCalledTimes(
			decision === 'declined' ? 0 : 1,
		);
		const history = conversation.getState().messages;
		expect(history.at(-1)?.text).toContain(
			{
				declined: 'declined',
				stale: 'not applied',
				error: 'applied, but the check failed: check unavailable',
			}[decision],
		);
		await conversation.approve();
		conversation.decline();
		await conversation.send('Try again');
		expect(reply.mock.calls[1][0]).toEqual([
			...history,
			{ role: 'user', text: 'Try again' },
		]);
		expect(conversation.getState().edit?.phase).toBe('review');
	});
}

test('failed replies roll back partial output, report the failure, and allow retry', async () => {
	const { conversation, reply } = fixture();
	await conversation.send('Edit this');
	await conversation.approve();
	const { messages, edit } = conversation.getState();
	expect(edit?.phase).toBe('checked');
	reply.mockImplementationOnce(async (_messages, _path, stream) => {
		stream('partial');
		throw new Error('offline');
	});
	await conversation.send('question');
	expect(conversation.getState()).toMatchObject({
		phase: 'idle',
		messages,
		edit,
		error: 'offline',
	});
	reply.mockResolvedValueOnce({ kind: 'answer' });
	await conversation.send('retry');
	expect(reply.mock.calls[2][0]).toEqual([
		...messages,
		{ role: 'user', text: 'retry' },
	]);
	expect(conversation.getState().error).toBeUndefined();
});

test('dispose aborts the active reply and ignores late text, edit requests, decisions, and subscribers', async () => {
	const { conversation, reply, read } = fixture();
	const pending = Promise.withResolvers<ChatReply>();
	reply.mockReturnValueOnce(pending.promise);
	const sending = conversation.send('Edit this');
	const [, , stream, signal] = reply.mock.calls[0];
	const state = conversation.getState();
	conversation.dispose();
	expect(signal.aborted).toBe(true);
	stream('late');
	pending.resolve({ kind: 'edit', instruction: 'late' });
	await sending;
	const notify = mock(() => {});
	conversation.subscribe(notify);
	await conversation.send('again');
	await conversation.approve();
	conversation.decline();
	expect(conversation.getState()).toBe(state);
	expect(reply).toHaveBeenCalledTimes(1);
	expect(notify).not.toHaveBeenCalled();
	expect(read).not.toHaveBeenCalled();
});

test('dispose during apply prevents the check and suppresses subsequent state updates', async () => {
	const { conversation, apply, check } = fixture();
	await conversation.send('Edit this');
	const pending = Promise.withResolvers<'applied'>();
	apply.mockReturnValueOnce(pending.promise);
	const approval = conversation.approve();
	const state = conversation.getState();
	conversation.dispose();
	pending.resolve('applied');
	await approval;
	expect(conversation.getState()).toBe(state);
	expect(check).not.toHaveBeenCalled();
});
