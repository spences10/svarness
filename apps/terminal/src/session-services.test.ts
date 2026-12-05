import {
	Conversation,
	type ChatMessage,
	type ChatModel,
} from '@sth/core';
import { open_store } from '@sth/storage';
import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bind_session_services } from './session-services.svelte';

const tools = {
	async list_files() {
		throw Error('Unexpected list');
	},
	async codemode() {
		return 'local result';
	},
};

test('a new launch reloads the theme and can resume completed turns, without replaying tools', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'sth-history-test-'));
	const file = join(dir, 'state.sqlite');
	let id = '';
	try {
		{
			const gate = Promise.withResolvers<void>();
			const chat = new Conversation({
				model: {
					async reply({ on_text }) {
						on_text('partial');
						await gate.promise;
						on_text(' answer');
					},
				},
			});
			const store = open_store(file);
			const session = bind_session_services(
				chat,
				store,
				'/project',
				tools,
			);
			try {
				const turn = chat.send('hello');
				expect(session.services.listSessions()).toEqual([]);
				gate.resolve();
				await turn;
				[id] = session.services.listSessions().map((item) => item.id);
				expect(id).toBeTruthy();
			} finally {
				session.dispose();
				chat.dispose();
				store.close();
			}
		}
		{
			const store = open_store(file);
			let seen: readonly ChatMessage[] = [];
			const model: ChatModel = {
				async reply({ messages, on_text }) {
					seen = messages;
					on_text('second answer');
				},
			};
			const chat = new Conversation({ model });
			const session = bind_session_services(
				chat,
				store,
				'/project',
				tools,
			);
			try {
				expect(chat.messages).toEqual([]);
				expect(
					session.services.listSessions('partial').map((s) => s.id),
				).toEqual([id]);
				expect(session.services.listSessions('notfound')).toEqual([]);
				session.services.resumeSession(id);
				expect(chat.messages.at(-1)?.text).toBe('partial answer');
				expect(seen).toEqual([]);
				await chat.send('follow-up');
				expect(seen.map((message) => message.text)).toEqual([
					'hello',
					'partial answer',
					'follow-up',
				]);
				expect(store.load('/project', id)).toHaveLength(4);
				session.services.newSession();
				expect(chat.messages).toEqual([]);
				expect(session.services.listSessions()).toHaveLength(1);
				expect(store.list('/other')).toEqual([]);
			} finally {
				session.dispose();
				chat.dispose();
				store.close();
			}
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('saves telemetry with the turn and usage() reads it back for the session and workspace', async () => {
	const chat = new Conversation({
		model: {
			async reply({ on_text, on_telemetry }) {
				on_text('answer');
				on_telemetry!({
					kind: 'request',
					started_at: 1,
					ended_at: 2,
					input_tokens: 10,
					output_tokens: 5,
					cache_read_tokens: 0,
					cache_write_tokens: 0,
					cost_usd: 0.5,
				});
				on_telemetry!({
					kind: 'tool',
					call_id: 'c',
					name: 'read',
					started_at: 1,
					ended_at: 2,
					is_error: false,
					result_bytes: 3,
				});
			},
		},
	});
	const store = open_store(':memory:');
	const session = bind_session_services(
		chat,
		store,
		'/project',
		tools,
	);
	try {
		await chat.send('hello');
		for (const scope of ['session', 'workspace'] as const) {
			const { totals, tools: top } = session.services.usage(scope);
			expect(totals).toMatchObject({
				turns: 1,
				requests: 1,
				tools: 1,
				input_tokens: 10,
				cost_usd: 0.5,
			});
			expect(top).toEqual([
				{ name: 'read', calls: 1, errors: 0, avg_ms: 1 },
			]);
		}
	} finally {
		session.dispose();
		store.close();
		chat.dispose();
	}
});
