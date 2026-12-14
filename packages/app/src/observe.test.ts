import { Conversation } from '@svarness/core';
import type { ChatModel, ReplyEvent } from '@svarness/domain';
import { open_observability } from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from 'vite-plus/test';
import { log_redactor, observe_model } from './observe.ts';

// A model whose only tool call fails, as the model layer reports it.
const failing: ChatModel = {
	async reply({ on_event }) {
		on_event({
			type: 'tool_start',
			call_id: 'c1',
			name: 'run_command',
		});

		on_event({
			type: 'tool_end',
			call_id: 'c1',
			name: 'run_command',
			started_at: 1000,
			ended_at: 1400,
			is_error: true,
			result_bytes: 60,
			detail: {
				arguments: JSON.stringify({
					command: 'pnpm test',
					token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
				}),
				output: 'Exit code 1.\n\nerror: cannot find module "x"',
			},
		});
		on_event({ type: 'text', delta: 'it failed' });
	},
};

test('a failing tool call reaches the events table with its arguments and error text', async () => {
	const db = open_database(':memory:');

	const observability = open_observability(db, {
		redact: log_redactor(undefined, undefined),
	});

	const stores = { observability };

	const chat: Conversation = new Conversation({
		model: observe_model(failing, stores, {
			workspace: '/w',
			session: () => 'session-1',
			messages: () => chat.messages,
		}),
	});

	await chat.send('run the tests');

	const [row] = db
		.prepare<Record<string, string | number | null>, []>(
			'SELECT * FROM tool_spans',
		)
		.all();

	expect(row).toMatchObject({
		session_id: 'session-1',
		turn_ordinal: 0,
		call_id: 'c1',
		tool_name: 'run_command',
		is_error: 1,
		exit_code: 1,
		duration_ms: 400,
	});
	expect(String(row.error_text)).toContain('cannot find module');
	const payload = String(row.payload_json);
	expect(payload).toContain('pnpm test');
	expect(payload).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz');

	// The saved conversation keeps the record, never the detail.
	expect(
		JSON.stringify(chat.messages.at(-1)?.telemetry),
	).not.toContain('pnpm test');
});

test('turn ordinals follow the user messages', async () => {
	const db = open_database(':memory:');

	const observability = open_observability(db, {
		redact: (text) => text,
	});

	const stores = { observability };

	const chat: Conversation = new Conversation({
		model: observe_model(failing, stores, {
			workspace: '/w',
			session: () => 's',
			messages: () => chat.messages,
		}),
	});

	await chat.send('one');
	await chat.send('two');

	expect(
		db
			.prepare<{ turn_ordinal: number }, []>(
				'SELECT turn_ordinal FROM turn_spans ORDER BY started_at, turn_ordinal',
			)
			.all()
			.map((r) => r.turn_ordinal),
	).toEqual([0, 1]);
});

test('events after a steering message land under the ordinal telemetry uses', async () => {
	const db = open_database(':memory:');

	const observability = open_observability(db, {
		redact: (text) => text,
	});

	const end = (call_id: string): ReplyEvent => ({
		type: 'tool_end',
		call_id,
		name: 'read',
		started_at: 1000,
		ended_at: 1100,
		is_error: false,
		result_bytes: 1,
	});

	const steered: ChatModel = {
		async reply({ on_event, steer }) {
			// Let the steering message be queued first.
			await sleep(1);
			on_event(end('before'));
			steer?.();
			on_event(end('after'));
		},
	};

	const chat: Conversation = new Conversation({
		model: observe_model(
			steered,
			{ observability },
			{
				workspace: '/w',
				session: () => 's',
				messages: () => chat.messages,
			},
		),
	});

	const sending = chat.send('first');
	chat.enqueue('and this', undefined, 'steer');
	await sending;

	const events = db
		.prepare<{ call_id: string; turn_ordinal: number }, []>(
			'SELECT call_id, turn_ordinal FROM tool_spans ORDER BY sequence',
		)
		.all();

	// Telemetry's rule: the user messages up to the reply holding the call,
	// minus one.
	const filed = (call_id: string) => {
		const index = chat.messages.findIndex((m) =>
			m.telemetry?.tools.some((t) => t.call_id === call_id),
		);

		return (
			chat.messages
				.slice(0, index + 1)
				.filter((m) => m.role === 'user').length - 1
		);
	};

	expect(events.map((e) => e.turn_ordinal)).toEqual([0, 1]);

	expect(events.map((e) => e.turn_ordinal)).toEqual([
		filed('before'),
		filed('after'),
	]);
	expect(
		db.prepare('SELECT turn_id FROM turn_spans').all(),
	).toHaveLength(2);
});
