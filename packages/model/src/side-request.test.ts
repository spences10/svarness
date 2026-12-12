import {
	fauxAssistantMessage,
	type FauxResponseStep,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import type { RequestRecord } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { faux_model } from './test/live-model.ts';

async function live(responses: FauxResponseStep[]) {
	const model = await faux_model(responses);

	if (!model.name || !model.suggest)
		throw new Error('The live model asks for names and suggestions.');

	return {
		name: model.name.bind(model),
		suggest: model.suggest.bind(model),
	};
}

// What a promise rejected with, or undefined when it did not.
async function failure(promise: Promise<unknown>) {
	try {
		await promise;
	} catch (error) {
		return error;
	}
}

const exchange = [
	{ role: 'user' as const, text: 'why is the query slow' },
	{ role: 'assistant' as const, text: 'It has no index on user_id.' },
];

const input = (record: (r: RequestRecord) => void) => ({
	messages: exchange,
	signal: new AbortController().signal,
	record,
});

test('a name is cleaned, bounded to 60 tokens and its request reported', async () => {
	const seen: (SimpleStreamOptions | undefined)[] = [];

	const model = await live([
		(_context, options) => {
			seen.push(options);

			return fauxAssistantMessage(
				'"Slow Query!"\nbecause of the index',
			);
		},
	]);

	const records: RequestRecord[] = [];

	expect(await model.name(input((r) => records.push(r)))).toBe(
		'slow-query',
	);
	expect(seen[0]?.maxTokens).toBe(60);
	expect(records).toHaveLength(1);
	expect(records[0]).toMatchObject({
		provider: 'fake',
		model: 'plain',
	});
	expect(records[0].input_tokens).toBeGreaterThan(0);
	expect(records[0].error).toBeUndefined();
});

test('an answer with nothing usable in it is no name, though it was a request', async () => {
	const model = await live([fauxAssistantMessage('---')]);
	const records: RequestRecord[] = [];

	expect(
		await model.name(input((r) => records.push(r))),
	).toBeUndefined();
	expect(records).toHaveLength(1);
});

test('a suggestion reports its request the same way', async () => {
	const model = await live([fauxAssistantMessage('add an index')]);
	const records: RequestRecord[] = [];

	expect(await model.suggest(input((r) => records.push(r)))).toBe(
		'add an index',
	);
	expect(records).toHaveLength(1);
});

test('a name stopped before it is sent throws and records nothing', async () => {
	const model = await live([fauxAssistantMessage('slow-query')]);
	const records: RequestRecord[] = [];
	const controller = new AbortController();
	controller.abort();

	expect(
		await failure(
			model.name({
				messages: exchange,
				signal: controller.signal,
				record: (r) => records.push(r),
			}),
		),
	).toBeInstanceOf(Error);
	// Stopped before the request began: nothing was sent, nothing to record.
	expect(records).toHaveLength(0);
});

test('a failing provider is reported as failed and throws', async () => {
	const model = await live([
		() => {
			throw new Error('provider down');
		},
	]);

	const records: RequestRecord[] = [];

	expect(
		await failure(model.name(input((r) => records.push(r)))),
	).toBeInstanceOf(Error);
	expect(records).toHaveLength(1);
	expect(records[0].error).toBe('Request failed.');
});
