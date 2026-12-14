import type {
	ChatModel,
	ExtraTool,
	ReplyInput,
} from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { Conversation } from './index.ts';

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
