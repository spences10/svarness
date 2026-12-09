import { expect, test } from 'vite-plus/test';
import { context_meter, last_request } from './context-meter.ts';
import type { ChatMessage, RequestRecord } from './contracts.ts';

const request = (
	over: Partial<RequestRecord> = {},
): RequestRecord => ({
	started_at: 0,
	ended_at: 1,
	input_tokens: 1000,
	output_tokens: 50,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0,
	context_window: 10_000,
	...over,
});

const reply = (...requests: RequestRecord[]): ChatMessage => ({
	role: 'assistant',
	text: '',
	telemetry: { requests, tools: [] },
});

test('no request, or an unknown window, shows no meter', () => {
	expect(context_meter([])).toBeUndefined();
	expect(
		context_meter([{ role: 'user', text: 'hi' }]),
	).toBeUndefined();

	expect(
		context_meter([reply(request({ context_window: undefined }))]),
	).toBeUndefined();
});

test('the meter adds input, cache read and cache write', () => {
	const meter = context_meter([
		reply(
			request({
				input_tokens: 100,
				cache_read_tokens: 3000,
				cache_write_tokens: 900,
			}),
		),
	]);

	expect(meter).toEqual({
		used: 4000,
		window: 10_000,
		percent: 40,
		warn: false,
	});
});

test('it warns from 80 percent, before the rounded figure shows it', () => {
	const at = (input_tokens: number) =>
		context_meter([reply(request({ input_tokens }))]);

	expect(at(7999)?.warn).toBe(false);
	expect(at(8000)?.warn).toBe(true);
	expect(at(7960)).toMatchObject({ percent: 80, warn: false });
});

test('the last request that finished is the one measured', () => {
	const failed = request({
		input_tokens: 0,
		error: 'Request failed.',
	});

	const messages = [
		reply(request({ input_tokens: 2000 })),
		reply(request({ input_tokens: 3000 }), failed),
	];

	expect(last_request(messages)?.input_tokens).toBe(3000);
	expect(context_meter(messages)?.used).toBe(3000);
});
