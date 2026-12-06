import { expect, test } from 'bun:test';
import { request_reasoning_summary } from './reasoning-summary';

test('asks for a detailed summary when reasoning is set', () => {
	expect(
		request_reasoning_summary({
			model: 'm',
			reasoning: { effort: 'high', summary: 'auto' },
		}),
	).toEqual<unknown>({
		model: 'm',
		reasoning: { effort: 'high', summary: 'detailed' },
	});
});

test('leaves payloads without reasoning alone', () => {
	expect(request_reasoning_summary({ model: 'm' })).toBeUndefined();
	expect(request_reasoning_summary(undefined)).toBeUndefined();
});
