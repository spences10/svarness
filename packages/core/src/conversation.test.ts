import { expect, mock, test } from 'bun:test';
import {
	Conversation,
	transcript_text,
	type ChangeRequest,
	type ChatModel,
	type ReplyInput,
	type WorkspaceWriter,
} from './index';

function memory_writer(files: Record<string, string> = {}) {
	const writes: [string, string | null, string][] = [];
	const writer: WorkspaceWriter = {
		async snapshot(path) {
			return files[path] ?? null;
		},
		async write(path, before, after) {
			if ((files[path] ?? null) !== before) return 'stale';
			writes.push([path, before, after]);
			files[path] = after;
			return 'applied';
		},
	};
	return { files, writes, writer };
}

// A model that streams, then performs the given change requests in order.
function scripted(
	text: string,
	...requests: ChangeRequest[]
): ChatModel & { inputs: ReplyInput[]; results: string[] } {
	const inputs: ReplyInput[] = [];
	const results: string[] = [];
	return {
		inputs,
		results,
		async reply(input) {
			inputs.push(input);
			input.on_text(text);
			for (const request of requests)
				results.push(await input.on_change!(request));
		},
	};
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('streams into the assistant message and replays the transcript on the next turn', async () => {
	const pending = Promise.withResolvers<void>();
	let input!: ReplyInput;
	const chat = new Conversation({
		model: {
			reply(i) {
				input = i;
				return pending.promise;
			},
		},
	});
	await chat.send('   ');
	expect(chat.messages).toEqual([]);
	const sent = chat.send(' Hello ');
	expect(chat.phase).toBe('replying');
	input.on_text('Hi');
	input.on_text(' there');
	expect(chat.messages.at(-1)!.text).toBe('Hi there');
	await chat.send('ignored while busy');
	pending.resolve();
	await sent;
	expect(chat.phase).toBe('idle');
	expect(chat.messages).toEqual([
		{ role: 'user', text: 'Hello' },
		{ role: 'assistant', text: 'Hi there' },
	]);
	expect(input.on_change).toBeUndefined();
});

test('a failed turn with no output is removed and reports the error', async () => {
	const chat = new Conversation({
		model: {
			async reply() {
				throw new Error('quota');
			},
		},
	});
	await chat.send('Hello');
	expect(chat.messages).toEqual([]);
	expect(chat.error).toBe('quota');
	expect(chat.phase).toBe('idle');
});

test('auto mode applies edits and writes, reporting results to the model', async () => {
	const { files, writer } = memory_writer({ 'a.ts': 'one two' });
	const model = scripted(
		'Done.',
		{ path: 'a.ts', old_text: 'two', new_text: '2' },
		{ path: 'new/b.md', contents: '# B\n' },
		{ path: 'a.ts', old_text: 'missing', new_text: 'x' },
		{ path: 'nope.ts', old_text: 'x', new_text: 'y' },
	);
	const chat = new Conversation({ model, writer });
	await chat.send('Change it');
	expect(files).toEqual({ 'a.ts': 'one 2', 'new/b.md': '# B\n' });
	expect(model.results[0]).toBe('Updated a.ts.');
	expect(model.results[1]).toBe('Created new/b.md.');
	expect(model.results[2]).toContain('not found');
	expect(model.results[3]).toContain('does not exist');
	const reply = chat.messages.at(-1)!;
	expect(reply.changes?.map((c) => [c.path, c.status])).toEqual([
		['a.ts', 'applied'],
		['new/b.md', 'applied'],
	]);
	expect(transcript_text(reply)).toBe(
		'Done.\n\n_Edited `a.ts`._\n_Created `new/b.md`._',
	);
});

test('an ambiguous old_text is rejected without writing', async () => {
	const { writes, writer } = memory_writer({ 'a.ts': 'x x' });
	const model = scripted('', {
		path: 'a.ts',
		old_text: 'x',
		new_text: 'y',
	});
	await new Conversation({ model, writer }).send('go');
	expect(model.results[0]).toContain('matches 2 places');
	expect(writes).toEqual([]);
});

test('ask mode waits for approval, supports amend, decline and approve all', async () => {
	const { files, writer } = memory_writer();
	const model = scripted(
		'',
		{ path: 'one', contents: '1' },
		{ path: 'two', contents: '2' },
		{ path: 'three', contents: '3' },
		{ path: 'four', contents: '4' },
	);
	const chat = new Conversation({ model, writer, mode: 'ask' });
	const turn = chat.send('make files');
	await tick();
	expect(chat.pending?.path).toBe('one');
	expect(files).toEqual({});
	chat.approve('one, amended');
	await tick();
	expect(chat.pending?.path).toBe('two');
	chat.decline();
	await tick();
	expect(chat.pending?.path).toBe('three');
	chat.approve_all();
	await turn;
	expect(chat.mode).toBe('auto');
	expect(chat.pending).toBeUndefined();
	expect(files).toEqual({
		one: 'one, amended',
		three: '3',
		four: '4',
	});
	expect(model.results[0]).toContain('amended');
	expect(model.results[1]).toContain('declined');
	expect(chat.messages.at(-1)!.changes!.map((c) => c.status)).toEqual(
		['applied', 'declined', 'applied', 'applied'],
	);
});

test('stop() declines a pending change and marks the turn stopped', async () => {
	const { files, writer } = memory_writer();
	const chat = new Conversation({
		model: {
			async reply({ on_change, signal }) {
				await on_change!({ path: 'x', contents: 'x' });
				signal.throwIfAborted();
			},
		},
		writer,
		mode: 'ask',
	});
	const turn = chat.send('go');
	await tick();
	expect(chat.pending).toBeDefined();
	chat.stop();
	await turn;
	expect(files).toEqual({});
	expect(chat.phase).toBe('idle');
	const reply = chat.messages.at(-1)!;
	expect(reply.changes![0].status).toBe('declined');
	expect(reply.text).toBe('_Stopped._');
});

test('a stale write is reported and not retried', async () => {
	const { writer } = memory_writer({ a: 'old' });
	const write = mock(async () => 'stale' as const);
	const model = scripted('', { path: 'a', contents: 'new' });
	await new Conversation({
		model,
		writer: { ...writer, write },
	}).send('go');
	expect(write).toHaveBeenCalledTimes(1);
	expect(model.results[0]).toContain('changed on disk');
});

test('the check runs only after turns that applied changes', async () => {
	const { writer } = memory_writer({ a: 'old' });
	const checker = mock(async (argv: readonly string[]) => ({
		command: argv.join(' '),
		exitCode: 1,
		output: 'fail',
	}));
	const chat = new Conversation({
		model: {
			async reply({ messages, on_change, on_text }) {
				if (messages.at(-1)!.text === 'edit')
					await on_change!({ path: 'a', contents: 'new' });
				else on_text('just talk');
			},
		},
		writer,
		checker,
		check: () => ['bun', 'test'],
	});
	await chat.send('hello');
	expect(checker).not.toHaveBeenCalled();
	await chat.send('edit');
	expect(checker).toHaveBeenCalledTimes(1);
	expect(chat.messages.at(-1)!.check).toEqual({
		command: 'bun test',
		exitCode: 1,
		output: 'fail',
	});
	expect(transcript_text(chat.messages.at(-1)!)).toContain(
		'_Check `bun test`: exit code 1._',
	);
});

test('restore replaces the transcript only when idle', async () => {
	const chat = new Conversation({ model: scripted('x') });
	chat.restore([{ role: 'user', text: 'old' }]);
	expect(chat.messages).toEqual([{ role: 'user', text: 'old' }]);
	const pending = Promise.withResolvers<void>();
	const busy = new Conversation({
		model: { reply: () => pending.promise },
	});
	const turn = busy.send('hi');
	expect(() => busy.restore([])).toThrow('Finish the current turn');
	pending.resolve();
	await turn;
});
