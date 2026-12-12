import {
	fauxAssistantMessage,
	type FauxResponseFactory,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { expect, test } from 'vite-plus/test';
import type { Caching } from './index.ts';
import { faux_model } from './test/live-model.ts';

// A live model whose requests report the stream options they were sent with.
async function live(caching: () => Caching) {
	const seen: (SimpleStreamOptions | undefined)[] = [];

	const answer =
		(text: string): FauxResponseFactory =>
		(_context, options) => {
			seen.push(options);

			return fauxAssistantMessage(text);
		};

	const model = await faux_model(
		[answer('hello'), answer('A name'), answer('## Goal\nSummary.')],
		{ caching },
	);

	return { model, seen };
}

const turns = [
	{ role: 'user' as const, text: 'question 0' },
	{ role: 'assistant' as const, text: 'answer 0' },
	{ role: 'user' as const, text: 'question 1' },
	{ role: 'assistant' as const, text: 'answer 1' },
];

test('a reply, a name and a summary all carry the session id and cache length', async () => {
	const { model, seen } = await live(() => ({
		session: 'session-1',
		retention: 'long',
	}));

	const signal = new AbortController().signal;

	await model.reply({
		messages: [{ role: 'user', text: 'hi' }],
		signal,
		on_event() {},
	});
	await model.name!({ messages: turns, signal });
	await model.summarize!({ messages: turns, signal });

	expect(seen).toHaveLength(3);

	for (const options of seen)
		expect(options).toMatchObject({
			sessionId: 'session-1',
			cacheRetention: 'long',
		});
});

test('the setting is read at each request, and Off sends no session id', async () => {
	let caching: Caching = { session: 'one', retention: 'short' };
	const { model, seen } = await live(() => caching);
	const signal = new AbortController().signal;

	const ask = () =>
		model.reply({
			messages: [{ role: 'user', text: 'hi' }],
			signal,
			on_event() {},
		});

	await ask();
	caching = { session: 'two', retention: 'none' };
	await ask();

	expect(seen[0]).toMatchObject({
		sessionId: 'one',
		cacheRetention: 'short',
	});
	expect(seen[1]?.cacheRetention).toBe('none');
	expect(seen[1]?.sessionId).toBeUndefined();
});
