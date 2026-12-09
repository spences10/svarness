import { expect, test } from 'vite-plus/test';
import {
	Conversation,
	type ChatModel,
	type ExtraTool,
	type ReplyInput,
} from './index.ts';

const ask: ExtraTool = {
	name: 'ask',
	description: 'Asks.',
	parameters: { type: 'object', properties: {} },
	run: async () => ({
		text: 'seen by the model',
		shown: '> **Asked:** Which?\n> **Answered:** this',
	}),
};

// A model that calls the first extra tool between two lines of text.
function calling(inputs: ReplyInput[] = []): ChatModel {
	return {
		async reply(input) {
			inputs.push(input);
			input.on_event({ type: 'text', delta: 'Let me ask.' });
			await input.extra_tools?.[0]?.run({}, input.signal);
			input.on_event({ type: 'text', delta: 'Thanks.' });
		},
	};
}

test('a turn offers the extension tools, read at its start', async () => {
	const inputs: ReplyInput[] = [];
	let offered: ExtraTool[] = [];

	const chat = new Conversation({
		model: calling(inputs),
		extra_tools: () => offered,
	});

	await chat.send('one');
	offered = [ask];
	await chat.send('two');

	expect(inputs[0].extra_tools).toEqual([]);
	expect(inputs[1].extra_tools?.map((t) => t.name)).toEqual(['ask']);
	chat.dispose();
});

test('what a call shows the user lands in the reply between its text', async () => {
	const chat = new Conversation({
		model: calling(),
		extra_tools: () => [ask],
	});

	await chat.send('go');
	const text = chat.messages.at(-1)!.text;

	expect(text).toContain('Let me ask.');
	expect(text).toContain('> **Asked:** Which?\n> **Answered:** this');
	expect(text.indexOf('Let me ask.')).toBeLessThan(
		text.indexOf('**Asked:**'),
	);
	expect(text.indexOf('**Asked:**')).toBeLessThan(
		text.indexOf('Thanks.'),
	);
	chat.dispose();
});

test('a call that ends after the turn was stopped shows nothing', async () => {
	const stopped: ChatModel = {
		async reply(input) {
			const run = input.extra_tools![0].run({}, input.signal);
			chat.stop();
			await run;
		},
	};

	const chat = new Conversation({
		model: stopped,
		extra_tools: () => [ask],
	});

	await chat.send('go');
	expect(chat.messages.at(-1)?.text ?? '').not.toContain('Asked');
	chat.dispose();
});

// A tool that asks for review, and what it was called with.
function reviewed(read_only = false) {
	const calls: unknown[] = [];

	const tool: ExtraTool = {
		name: 'push',
		description: 'Pushes.',
		parameters: { type: 'object', properties: {} },
		review: () => (read_only ? undefined : 'it may change things'),
		run: async (args) => {
			calls.push(args);

			return { text: 'pushed' };
		},
	};

	return { tool, calls };
}

type Result = { text: string; is_error?: boolean };

// A model that makes the first extra tool's calls and keeps the results.
function pushing(results: Result[] = []): ChatModel {
	return {
		async reply(input) {
			for (let i = 0; i < 2; i++)
				results.push(
					await input.extra_tools![0].run({ n: i }, input.signal),
				);
		},
	};
}

const ticks = () => new Promise((resolve) => setTimeout(resolve, 0));

test('ask mode reviews a call the tool asks to have reviewed', async () => {
	const { tool, calls } = reviewed();
	const results: Result[] = [];

	const chat = new Conversation({
		model: pushing(results),
		extra_tools: () => [tool],
		mode: 'ask',
	});

	const sent = chat.send('go');
	await ticks();
	expect(chat.pending_command?.tool).toBe('push');
	expect(chat.pending_command?.reason).toBe('it may change things');
	expect(chat.pending_command?.command).toContain('"n": 0');
	expect(calls).toEqual([]);
	chat.approve();
	await ticks();
	expect(calls).toEqual([{ n: 0 }]);
	chat.decline();
	await sent;

	expect(calls).toEqual([{ n: 0 }]);
	expect(results[1].is_error).toBe(true);
	expect(results[1].text).toContain('declined');
	expect(chat.messages[1].commands?.map((c) => c.status)).toEqual([
		'done',
		'declined',
	]);
	expect(chat.messages[1].commands?.[0].exit_code).toBe(0);
	expect(chat.messages[1].commands?.[0].output).toBe('pushed');
	chat.dispose();
});

test('ask mode runs a reviewed tool at once when the rules leave tools unreviewed', async () => {
	const { tool, calls } = reviewed();
	const results: Result[] = [];

	const chat = new Conversation({
		model: pushing(results),
		extra_tools: () => [tool],
		mode: 'ask',
		rules: () => ({ outside_writes: true, tools_unreviewed: true }),
	});

	await chat.send('go');
	expect(chat.pending_command).toBeUndefined();
	expect(calls).toEqual([{ n: 0 }, { n: 1 }]);
	chat.dispose();
});

test('ask mode reviews a call a codemode script makes to a tool the model is not declared', async () => {
	const { tool, calls } = reviewed();
	const results: Result[] = [];

	const chat = new Conversation({
		model: pushing(results),
		extra_tools: () => [{ ...tool, codemode: 'only' }],
		mode: 'ask',
	});

	const sent = chat.send('go');
	await ticks();
	expect(chat.pending_command?.tool).toBe('push');
	expect(calls).toEqual([]);
	chat.decline();
	await ticks();
	chat.decline();
	await sent;

	expect(calls).toEqual([]);
	expect(results.every((r) => r.is_error)).toBe(true);
	chat.dispose();
});

test('approve all runs the call and switches to auto', async () => {
	const { tool, calls } = reviewed();

	const chat = new Conversation({
		model: pushing(),
		extra_tools: () => [tool],
		mode: 'ask',
	});

	const sent = chat.send('go');
	await ticks();
	chat.approve_all();
	await sent;

	expect(chat.mode).toBe('auto');
	expect(calls).toEqual([{ n: 0 }, { n: 1 }]);
	chat.dispose();
});

test('auto mode, a tool that does not ask and a sandbox run at once', async () => {
	const { tool, calls } = reviewed();
	const harmless = reviewed(true);

	const auto = new Conversation({
		model: pushing(),
		extra_tools: () => [tool],
	});

	const quiet = new Conversation({
		model: pushing(),
		extra_tools: () => [harmless.tool],
		mode: 'ask',
	});

	const boxed = new Conversation({
		model: pushing(),
		extra_tools: () => [tool],
		mode: 'ask',
		rules: () => ({ outside_writes: false, sandbox: true }),
	});

	await auto.send('go');
	await quiet.send('go');
	await boxed.send('go');
	expect(calls.length).toBe(4);
	expect(harmless.calls.length).toBe(2);
	expect(auto.messages[1].commands).toBeUndefined();
	auto.dispose();
	quiet.dispose();
	boxed.dispose();
});

test('a conversation follows the mode of its source', async () => {
	const { tool, calls } = reviewed();
	let mode: 'auto' | 'ask' = 'ask';

	const chat = new Conversation({
		model: pushing(),
		extra_tools: () => [tool],
		mode: 'auto',
		mode_source: () => mode,
	});

	const sent = chat.send('go');
	await ticks();
	expect(chat.pending_command?.tool).toBe('push');
	mode = 'auto';
	chat.approve();
	await sent;
	expect(calls.length).toBe(2);
	chat.dispose();
});
