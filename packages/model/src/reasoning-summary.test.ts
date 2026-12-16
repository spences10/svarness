import { expect, test } from 'vite-plus/test';
import { request_reasoning_summary } from './reasoning-summary.ts';

test('asks for the configured summary when reasoning is set', () => {
	expect(
		request_reasoning_summary(
			{
				model: 'm',
				reasoning: { effort: 'high', summary: 'auto' },
			},
			{ SVARNESS_REASONING_SUMMARY: 'detailed' },
		),
	).toEqual<unknown>({
		model: 'm',
		reasoning: { effort: 'high', summary: 'detailed' },
	});
});

test('leaves missing or malformed reasoning alone', () => {
	const env = { SVARNESS_REASONING_SUMMARY: 'detailed' };

	for (const payload of [
		undefined,
		{ model: 'm' },
		{ reasoning: null },
		{ reasoning: 'high' },
		{ reasoning: [] },
	])
		expect(request_reasoning_summary(payload, env)).toBeUndefined();
});

test('leaves the provider summary alone by default and logs it on request', () => {
	const payload = { reasoning: { effort: 'high', summary: 'auto' } };
	const lines: string[] = [];

	expect(
		request_reasoning_summary(payload, {}, () => {}),
	).toBeUndefined();
	expect(
		request_reasoning_summary(
			payload,
			{ SVARNESS_DEBUG_PAYLOAD: '1' },
			(line) => lines.push(line),
		),
	).toBeUndefined();
	expect(lines).toEqual([
		'svarness payload reasoning: {"effort":"high","summary":"auto"}',
	]);
});

test('ignores an unknown summary value', () => {
	expect(
		request_reasoning_summary(
			{ reasoning: { effort: 'high' } },
			{ SVARNESS_REASONING_SUMMARY: 'verbose' },
		),
	).toBeUndefined();
});
