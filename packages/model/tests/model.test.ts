import type { ToolCall } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';
import { createLiveModel, read_proposal } from '../src/index';

const call: ToolCall = {
	type: 'toolCall',
	id: '1',
	name: 'propose_edit',
	arguments: { after: '', summary: 'Clear the file' },
};

test('returns the proposed text verbatim, including empty contents', () => {
	for (const after of ['', 'line 1\r\nline 2\n']) {
		const args = { after, summary: 'Replace the file' };
		expect(
			read_proposal({
				stopReason: 'toolUse',
				content: [{ ...call, arguments: args }],
			}),
		).toEqual(args);
	}
});

test('rejects incomplete or failed responses even when they contain valid arguments', () => {
	for (const stop_reason of [
		'length',
		'aborted',
		'error',
		'stop',
	] as const) {
		expect(() =>
			read_proposal({ stopReason: stop_reason, content: [call] }),
		).toThrow();
	}
});

test('requires exactly one matching tool call and strictly typed fields', () => {
	const invalid: ToolCall[][] = [
		[],
		[call, call],
		[{ ...call, name: 'write' }],
		[{ ...call, argumentsError: 'malformed JSON' }],
		[{ ...call, arguments: { after: 42, summary: 'oops' } }],
		[{ ...call, arguments: { summary: 'missing after' } }],
		[{ ...call, arguments: { ...call.arguments, path: 'other.ts' } }],
	];
	for (const content of invalid) {
		expect(() =>
			read_proposal({ stopReason: 'toolUse', content }),
		).toThrow();
	}
});

test('an already aborted request needs neither credentials nor network', async () => {
	const model = createLiveModel();
	const reason = new Error('Cancelled by user');
	const outcome = await model
		.propose(
			{ path: 'demo.txt', before: 'old', instruction: 'change it' },
			AbortSignal.abort(reason),
		)
		.catch((error) => error);
	expect(outcome).toBe(reason);
});
