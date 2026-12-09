import {
	fauxAssistantMessage,
	fauxProvider,
	type Context,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_model_access } from './access.ts';
import { create_live_model, type Caching } from './index.ts';

const roots: string[] = [];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

// A live model whose requests report the stream options they were sent with.
async function live(caching: () => Caching) {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-cache-'));
	roots.push(dir);

	const access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});

	const faux = fauxProvider({
		provider: 'fake',
		models: [{ id: 'plain', reasoning: false }],
	});

	const seen: (SimpleStreamOptions | undefined)[] = [];

	const answer =
		(text: string) =>
		(_context: Context, options?: SimpleStreamOptions) => {
			seen.push(options);

			return fauxAssistantMessage(text);
		};

	faux.setResponses([
		answer('hello'),
		answer('A name'),
		answer('## Goal\nSummary.'),
	]);
	access.register(faux.provider);

	const model = create_live_model(
		undefined,
		() => ({ provider: 'fake', model: 'plain' }),
		Promise.resolve(access),
		undefined,
		undefined,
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
