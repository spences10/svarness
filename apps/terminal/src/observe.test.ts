import { Conversation, type ChatModel } from '@svarness/core';
import { open_observability } from '@svarness/observability';
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { log_redactor, observe_model } from './observe';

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
					command: 'bun test',
					token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
				}),
				output: 'Exit code 1.\n\nerror: cannot find module "x"',
			},
		});
		on_event({ type: 'text', delta: 'it failed' });
	},
};

test('a failing tool call reaches the events table with its arguments and error text', async () => {
	const db = new Database(':memory:');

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
		.query<Record<string, string | number | null>, []>(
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
	expect(payload).toContain('bun test');
	expect(payload).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz');

	// The saved conversation keeps the record, never the detail.
	expect(
		JSON.stringify(chat.messages.at(-1)?.telemetry),
	).not.toContain('bun test');
});

test('turn ordinals follow the user messages', async () => {
	const db = new Database(':memory:');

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
			.query<{ turn_ordinal: number }, []>(
				'SELECT turn_ordinal FROM turn_spans ORDER BY started_at, turn_ordinal',
			)
			.all()
			.map((r) => r.turn_ordinal),
	).toEqual([0, 1]);
});
