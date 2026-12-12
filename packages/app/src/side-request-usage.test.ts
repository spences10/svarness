import { open_context } from '@svarness/context';
import {
	Conversation,
	type ChatModel,
	type RequestRecord,
} from '@svarness/core';
import { open_history } from '@svarness/history';
import { open_database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import { notice_text } from '@svarness/view';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from 'vite-plus/test';
import { bind_session_services } from './session-services.svelte.ts';
import { usage_notice } from './usage-text.ts';

const tools = {
	async list_files() {
		throw Error('Unexpected list');
	},
	async read() {
		return 'file text';
	},
	async codemode() {
		return 'local result';
	},
};

const side_record = (cost_usd: number): RequestRecord => ({
	provider: 'p',
	model: 'm',
	started_at: 1,
	ended_at: 2,
	stop_reason: 'stop',
	input_tokens: 40,
	output_tokens: 5,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd,
});

const reply_record = { ...side_record(0.5), input_tokens: 1000 };

function open(
	model: ChatModel,
	auto_name: () => boolean = () => true,
) {
	const db = open_database(':memory:');
	const history = open_history(db);
	const telemetry = open_telemetry(db);
	const chat = new Conversation({ model });

	const session = bind_session_services(
		chat,
		{ history, telemetry, context: open_context(db), auto_name },
		'/project',
		tools,
	);

	return {
		chat,
		session,
		history,
		close() {
			session.dispose();
			chat.dispose();
			db.close();
		},
	};
}

const answering = (extra: Partial<ChatModel>): ChatModel => ({
	async reply({ on_event }) {
		on_event({ type: 'text', delta: 'the query is unbounded' });
		on_event({ type: 'request', ...reply_record });
	},
	...extra,
});

test('a suggestion and a name are recorded in usage, apart from the turn', async () => {
	const s = open(
		answering({
			async suggest({ record }) {
				record?.(side_record(0.01));

				return 'add an index';
			},
			async name({ record }) {
				record?.(side_record(0.02));

				return 'slow-query';
			},
		}),
	);

	try {
		await s.chat.send('why is it slow');
		await sleep(30);

		const { totals, side } = s.session.services.usage('session');
		expect(totals.requests).toBe(1);
		expect(totals.input_tokens).toBe(1000 + 40 + 40);
		expect(totals.cost_usd).toBeCloseTo(0.53);
		expect(side?.map((k) => [k.kind, k.requests])).toEqual([
			['naming', 1],
			['suggestion', 1],
		]);
		expect(s.session.services.usage('workspace').side).toHaveLength(
			2,
		);

		// The reply's own usage and the context meter do not see them.
		expect(s.chat.messages.at(-1)?.telemetry?.requests).toHaveLength(
			1,
		);

		const text = notice_text(usage_notice(s.session.services));
		expect(text).toContain('1 turn · 1 request · 0 tool calls');
		expect(text).toContain('Side requests · naming x1 $0.02');
		expect(text).toContain('suggestion x1 $0.01');
	} finally {
		s.close();
	}
});

test('the first exchange names the session as auto, and a manual name is kept', async () => {
	const s = open(answering({ name: async () => 'slow-query' }));

	try {
		await s.chat.send('why is it slow');
		await sleep(30);
		expect(s.session.services.session_title()).toEqual({
			title: 'slow-query',
			source: 'auto',
		});

		// A later save keeps the name.
		await s.chat.send('and the second query');
		expect(s.session.services.session_title()?.title).toBe(
			'slow-query',
		);

		s.session.services.rename_session('mine');
		await s.chat.send('one more');
		expect(s.session.services.session_title()).toEqual({
			title: 'mine',
			source: 'manual',
		});
	} finally {
		s.close();
	}
});

test('a manual name set while the request runs is not overwritten', async () => {
	const gate = Promise.withResolvers<string>();
	const s = open(answering({ name: () => gate.promise }));

	try {
		await s.chat.send('why is it slow');
		s.session.services.rename_session('mine');
		gate.resolve('slow-query');
		await sleep(30);

		expect(s.session.services.session_title()?.title).toBe('mine');
	} finally {
		s.close();
	}
});

test('a failed name leaves the derived title, with the failure still recorded', async () => {
	const s = open(
		answering({
			async name({ record }) {
				record?.({ ...side_record(0), error: 'Request failed.' });
				throw new Error('provider down');
			},
		}),
	);

	try {
		await s.chat.send('why is it slow');
		await sleep(30);

		expect(s.session.services.session_title()).toEqual({
			title: 'why is it slow',
			source: 'derived',
		});
		expect(
			s.session.services.usage('session').side?.[0],
		).toMatchObject({
			kind: 'naming',
			requests: 1,
		});
	} finally {
		s.close();
	}
});

test('with the setting off no name is asked for', async () => {
	let asked = 0;

	const s = open(
		answering({
			async name() {
				asked++;

				return 'slow-query';
			},
		}),
		() => false,
	);

	try {
		await s.chat.send('why is it slow');
		await sleep(30);

		expect(asked).toBe(0);
		expect(s.session.services.session_title()?.source).toBe(
			'derived',
		);
	} finally {
		s.close();
	}
});

test('a resumed session is not named', async () => {
	let asked = 0;
	let on = false;

	const s = open(
		answering({
			async name() {
				asked++;

				return 'slow-query';
			},
		}),
		() => on,
	);

	try {
		await s.chat.send('why is it slow');
		const [saved] = s.session.services.list_sessions();
		on = true;
		s.session.services.new_session();
		s.session.services.resume_session(saved.id);
		await sleep(30);

		expect(asked).toBe(0);
		expect(s.session.services.session_title()?.source).toBe(
			'derived',
		);
	} finally {
		s.close();
	}
});

test('the composer name follows the title: none, auto, manual, another session', async () => {
	const s = open(answering({ name: async () => 'slow-query' }));
	const names = () => s.session.services.session_name?.();

	try {
		expect(names()).toBe('');
		await s.chat.send('why is it slow');
		await sleep(30);
		expect(names()).toBe('slow-query');

		s.session.services.rename_session('mine');
		expect(names()).toBe('mine');

		const [saved] = s.session.services.list_sessions();
		s.session.services.new_session();
		expect(names()).toBe('');
		s.session.services.resume_session(saved.id);
		expect(names()).toBe('mine');
	} finally {
		s.close();
	}
});
