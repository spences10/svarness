import type { ReplyEvent } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { test_stores } from '../test/stores.ts';
import { workflow_trace } from './workflow-trace.ts';

const where = {
	workspace: '/private',
	session_id: 'private-session',
};

function fixture() {
	const { observability: log } = test_stores();
	let id = 0;

	return {
		log,
		trace: () => log.trace(where.session_id),
		record: (ordinal: number, ...events: ReplyEvent[]) => {
			for (const event of events) log.record(where, ordinal, event);
			log.end_turn(where);
		},
		tool: (
			started_at: number,
			ended_at: number,
			code: number,
			name = 'run_command',
		): ReplyEvent => ({
			type: 'tool_end',
			call_id: String(++id),
			name,
			started_at,
			ended_at,
			is_error: code !== 0,
			result_bytes: 20,
			detail: {
				arguments: '{"command":"private shell command"}',
				exit_code: name === 'run_command' ? code : null,
				output: `Exit code ${code}.\nprivate output`,
			},
		}),
	};
}

const request: ReplyEvent = {
	type: 'request',
	model: 'small',
	error: 'Request stopped.',
	started_at: 100,
	ended_at: 1600,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0,
};

test('reports the first completed failure, a later call and the actual check without payloads', () => {
	const { record, trace, tool, log } = fixture();
	record(
		3,
		tool(0, 40, 1, 'read'),
		tool(10, 20, 127),
		tool(50, 60, 0),
	);
	log.record_outcome(where, 3, {
		type: 'check',
		command: 'private check',
		output: 'private check output',
		started_at: 80,
		ended_at: 180,
		status: 'failed',
		exit_code: 7,
	});

	const text = workflow_trace(trace());
	expect(text).toContain('Live session trace');
	expect(text).toContain('not a saved checkpoint');
	expect(text).toContain('Turn 4');
	expect(text).toContain(
		'First recorded failure: tool run_command · exit code 127 · 10ms · span #2',
	);
	expect(text).toContain(
		'Later, no error recorded: tool run_command · exit code 0',
	);
	expect(text).toContain('Failed: tool read · 40ms');
	expect(text).toContain('Failed: check · exit code 7 · 100ms');
	expect(text).not.toMatch(/private|recovered|passed|succeeded/);
});

test('selects by one-based ordinal and keeps rewound runs separate', () => {
	const { record, trace, tool, log } = fixture();
	record(4, request);
	log.record_outcome(where, 4, {
		type: 'revert',
		kind: 'rewind',
		files: false,
		reverted: 0,
		stale: 0,
		failed: 0,
	});
	record(4, {
		...request,
		started_at: 1700,
		ended_at: 1800,
		error: undefined,
	});
	record(5, tool(1900, 1910, 3));

	const text = workflow_trace(trace(), 5);
	expect(text).toContain('Turn 5.1 · Rewound');
	expect(text).toContain('model small · interrupted · 1.5s');
	expect(text).toContain('Turn 5.2\nNo failures recorded.');
	expect(text).not.toMatch(/run_command|Later, no error/);
});

test('does not count parallel or unfinished calls as follow-ups', () => {
	const { record, trace, tool } = fixture();
	record(0, tool(0, 10, 2), tool(5, 15, 0), {
		type: 'tool_start',
		call_id: 'open',
		name: 'run_command',
	});

	const text = workflow_trace(trace());
	expect(text).toContain('unfinished calls');
	expect(text).not.toMatch(/exit code 0|Later, no error/);
});

test('bounds the latest failed runs and calls, without losing the first failure', () => {
	const { record, trace, tool } = fixture();

	for (let i = 0; i < 5; i++) {
		const at = i * 100;
		record(
			i,
			...Array.from({ length: 12 }, (_, n) =>
				tool(at + n, at + n + 1, n + 1),
			),
		);
	}

	record(5, tool(500, 510, 0));

	const text = workflow_trace(trace());
	expect(text).toContain('latest 3 of 5');
	expect(text).toContain('Turn 5');
	expect(text).toContain('exit code 1 ·');
	expect(text).toContain('9 omitted');
	expect(text).toContain('exit code 12 ·');
	expect(text).not.toMatch(/Turn [126]|exit code 2 ·/);
});

test('distinguishes empty, incomplete and failure-free traces and withholds unsafe identifiers', () => {
	const { record, trace, tool } = fixture();
	expect(workflow_trace(trace())).toContain('Nothing is recorded');
	record(8, tool(0, 10, 0));
	expect(workflow_trace(trace())).toContain('No failures recorded');
	const missing = workflow_trace({ ...trace(), capped: true }, 2);
	expect(missing).toContain('older ones are left out');
	expect(missing).toContain('Turn 2 is not in the retained trace');
	record(
		9,
		tool(20, 30, 1, 'read\nprivate'),
		tool(30, 40, 1, `sk-${'x'.repeat(30)}`),
	);
	expect(workflow_trace(trace())).not.toMatch(/private|sk-/);
});
