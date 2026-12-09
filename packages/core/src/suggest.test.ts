import { describe, expect, test } from 'vite-plus/test';
import type {
	ChatMessage,
	ChatModel,
	SuggestInput,
} from './contracts.ts';
import { Conversation } from './conversation.svelte.ts';
import { Suggestion } from './suggest.svelte.ts';

const exchange: ChatMessage[] = [
	{ role: 'user', text: 'why is it slow' },
	{ role: 'assistant', text: 'the query is unbounded' },
];

// A model whose only behaviour is the suggestion.
function model(
	suggest?: (input: SuggestInput) => Promise<string | undefined>,
): ChatModel {
	return { reply: async () => {}, ...(suggest && { suggest }) };
}

const answering = (text: string, onask?: () => void) =>
	model(async () => {
		onask?.();

		return text;
	});

describe('Suggestion', () => {
	test('offers what the model answered', async () => {
		const suggestion = new Suggestion(
			answering('add an index'),
			() => true,
		);

		await suggestion.offer(exchange, true);

		expect(suggestion.text).toBe('add an index');
	});

	test('does not ask while the session is not waiting', async () => {
		let asked = 0;

		const suggestion = new Suggestion(
			answering('add an index', () => asked++),
			() => true,
		);

		await suggestion.offer(exchange, false);

		expect(asked).toBe(0);
		expect(suggestion.text).toBe('');
	});

	test('asks about one exchange once, however often it settles', async () => {
		let asked = 0;

		const suggestion = new Suggestion(
			answering('add an index', () => asked++),
			() => true,
		);

		await suggestion.offer(exchange, true);
		await suggestion.offer(exchange, true);
		await suggestion.offer(exchange, true);

		expect(asked).toBe(1);
	});

	test('asks again once the conversation moves on', async () => {
		let asked = 0;

		const suggestion = new Suggestion(
			answering('add an index', () => asked++),
			() => true,
		);

		await suggestion.offer(exchange, true);
		await suggestion.offer(
			[...exchange, { role: 'user', text: 'thanks' }],
			true,
		);

		expect(asked).toBe(2);
	});

	test('stays empty when the model offers nothing', async () => {
		const suggestion = new Suggestion(
			model(async () => undefined),
			() => true,
		);

		await suggestion.offer(exchange, true);

		expect(suggestion.text).toBe('');
	});

	test('does nothing at all without a suggest on the model', async () => {
		const suggestion = new Suggestion(model(), () => true);

		await suggestion.offer(exchange, true);

		expect(suggestion.text).toBe('');
	});

	test('swallows a failure: a suggestion is a nicety', async () => {
		const suggestion = new Suggestion(
			model(async () => {
				throw new Error('no network');
			}),
			() => true,
		);

		await suggestion.offer(exchange, true);

		expect(suggestion.text).toBe('');
	});

	test('drops an answer that arrives after a dismiss', async () => {
		let release: (text: string) => void = () => {};

		const held = new Promise<string>((resolve) => {
			release = resolve;
		});

		const suggestion = new Suggestion(
			model(() => held),
			() => true,
		);

		const offering = suggestion.offer(exchange, true);

		suggestion.dismiss();
		release('add an index');
		await offering;

		expect(suggestion.text).toBe('');
	});

	test('drops an answer once the session stops waiting', async () => {
		let waiting = true;

		const suggestion = new Suggestion(
			answering('add an index'),
			() => waiting,
		);

		const offering = suggestion.offer(exchange, true);

		waiting = false;
		await offering;

		expect(suggestion.text).toBe('');
	});

	test('dismiss clears the text', async () => {
		const suggestion = new Suggestion(
			answering('add an index'),
			() => true,
		);

		await suggestion.offer(exchange, true);
		suggestion.dismiss();

		expect(suggestion.text).toBe('');
	});
});

describe('Conversation suggestion', () => {
	// Replies with text, and suggests whatever `next` holds when asked.
	function suggesting(
		next: () => Promise<string | undefined>,
	): ChatModel {
		return {
			async reply(input) {
				input.on_event({
					type: 'text',
					delta: 'the query is unbounded',
				});
			},
			suggest: next,
		};
	}

	const settled = () => new Promise((done) => setTimeout(done, 0));

	test('a turn that settles offers a suggestion', async () => {
		const chat = new Conversation({
			model: suggesting(async () => 'add an index'),
		});

		await chat.send('why is it slow');
		await settled();

		expect(chat.suggestion).toBe('add an index');
	});

	test('switching sessions clears the suggestion', async () => {
		const chat = new Conversation({
			model: suggesting(async () => 'add an index'),
		});

		await chat.send('why is it slow');
		await settled();
		chat.restore([]);

		expect(chat.suggestion).toBe('');
	});

	test('an answer that arrives after a session switch is dropped', async () => {
		let release: (text: string) => void = () => {};

		const held = new Promise<string>((resolve) => {
			release = resolve;
		});

		let asked = false;

		const chat = new Conversation({
			model: suggesting(() => {
				asked = true;

				return held;
			}),
		});

		await chat.send('why is it slow');
		await settled();
		// The request is in flight when the session changes.
		expect(asked).toBe(true);
		chat.restore([]);
		release('add an index');
		await settled();

		expect(chat.suggestion).toBe('');
	});
});
