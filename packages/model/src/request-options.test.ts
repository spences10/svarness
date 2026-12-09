import {
	fauxAssistantMessage,
	fauxProvider,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_model_access } from './access.ts';
import { create_live_model } from './index.ts';
import { request_options } from './request-options.ts';

const roots: string[] = [];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

test('nothing set passes nothing, so the provider defaults stand', () => {
	expect(request_options({}, { maxTokens: 4000 })).toEqual({});
});

test('timeout, retries and reply length become Pi stream options', () => {
	expect(
		request_options(
			{ timeout_ms: 60000, max_retries: 0, max_tokens: 8192 },
			{ maxTokens: 64000 },
		),
	).toEqual({ timeoutMs: 60000, maxRetries: 0, maxTokens: 8192 });
});

test('a reply length above the model limit is the model limit', () => {
	expect(
		request_options({ max_tokens: 32768 }, { maxTokens: 8192 })
			.maxTokens,
	).toBe(8192);
});

test('a proxy goes in the provider env and the fetch the provider uses', () => {
	const options = request_options(
		{ proxy: ' http://localhost:3128 ' },
		{ maxTokens: 1 },
	);

	expect(options.env).toEqual({
		HTTP_PROXY: 'http://localhost:3128',
		HTTPS_PROXY: 'http://localhost:3128',
	});
	expect(options.fetch).toBeInstanceOf(Function);
});

// A live reply on a fake provider, with the options its stream saw.
async function seen_options(
	requests: NonNullable<
		Parameters<typeof create_live_model>[5]
	>['requests'],
) {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-request-'));
	roots.push(dir);

	const access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});

	const faux = fauxProvider({
		provider: 'fake',
		models: [{ id: 'plain', reasoning: false }],
	});

	let options: SimpleStreamOptions | undefined;

	faux.setResponses([
		(_context, stream_options) => {
			options = stream_options;

			return fauxAssistantMessage('ok');
		},
	]);
	access.register(faux.provider);

	await create_live_model(
		undefined,
		() => ({ provider: 'fake', model: 'plain' }),
		Promise.resolve(access),
		undefined,
		undefined,
		{ requests },
	).reply({
		messages: [{ role: 'user', text: 'hi' }],
		signal: new AbortController().signal,
		on_event() {},
	});

	return options;
}

test('a reply is requested with the settings read at that request', async () => {
	const options = await seen_options(() => ({
		timeout_ms: 60000,
		max_retries: 1,
		max_tokens: 1024,
	}));

	expect(options).toMatchObject({
		timeoutMs: 60000,
		maxRetries: 1,
		maxTokens: 1024,
	});
});

test('with no settings a reply sets none of them', async () => {
	const options = await seen_options(undefined);

	expect(options?.timeoutMs).toBeUndefined();
	expect(options?.maxRetries).toBeUndefined();
});
