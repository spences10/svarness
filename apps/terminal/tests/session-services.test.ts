import {
	createConversation,
	type ChatMessage,
	type ChatModel,
} from '@sth/core';
import { open_store } from '@sth/storage';
import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bind_session_services } from '../src/session-services';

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
			const chat = createConversation({
				async reply(_messages, _target, text) {
					text('partial');
					await gate.promise;
					text(' answer');
					return { kind: 'answer' };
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
				session.services.chooseTheme('Neon Afterglow');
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
				async reply(messages, _target, text) {
					seen = messages;
					text('second answer');
					return { kind: 'answer' };
				},
			};
			const chat = createConversation(model);
			const session = bind_session_services(
				chat,
				store,
				'/project',
				tools,
			);
			try {
				expect(session.services.initialTheme).toBe('Neon Afterglow');
				expect(chat.getState().messages).toEqual([]);
				expect(
					session.services.listSessions('partial').map((s) => s.id),
				).toEqual([id]);
				expect(session.services.listSessions('notfound')).toEqual([]);
				session.services.resumeSession(id);
				expect(chat.getState().messages.at(-1)?.text).toBe(
					'partial answer',
				);
				expect(seen).toEqual([]);
				await chat.send('follow-up');
				expect(seen.map((message) => message.text)).toEqual([
					'hello',
					'partial answer',
					'follow-up',
				]);
				expect(store.load('/project', id)).toHaveLength(4);
				session.services.newSession();
				expect(chat.getState().messages).toEqual([]);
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
