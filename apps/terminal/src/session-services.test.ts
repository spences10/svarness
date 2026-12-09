import { open_context } from '@svarness/context';
import {
	Conversation,
	type ChatMessage,
	type ChatModel,
	type WidgetSource,
} from '@svarness/core';
import { open_history } from '@svarness/history';
import { open_database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import { expect, test } from 'vite-plus/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bind_session_services } from './session-services.svelte.ts';

function open_stores(path: string) {
	const db = open_database(path);

	return {
		db,
		history: open_history(db),
		telemetry: open_telemetry(db),
		context: open_context(db),
	};
}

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

test('a new launch reloads the theme and can resume completed turns, without replaying tools', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-history-test-'));
	const file = join(dir, 'state.sqlite');
	let id = '';

	try {
		{
			const gate = Promise.withResolvers<void>();

			const chat = new Conversation({
				model: {
					async reply({ on_event }) {
						on_event({ type: 'text', delta: 'partial' });
						await gate.promise;
						on_event({ type: 'text', delta: ' answer' });
					},
				},
			});

			const stores = open_stores(file);

			const session = bind_session_services(
				chat,
				stores,
				'/project',
				tools,
			);

			try {
				const turn = chat.send('hello');
				expect(session.services.list_sessions()).toEqual([]);
				gate.resolve();
				await turn;
				[id] = session.services
					.list_sessions()
					.map((item) => item.id);
				expect(id).toBeTruthy();
			} finally {
				session.dispose();
				chat.dispose();
				stores.db.close();
			}
		}

		{
			const stores = open_stores(file);
			let seen: readonly ChatMessage[] = [];

			const model: ChatModel = {
				async reply({ messages, on_event }) {
					seen = messages;
					on_event({ type: 'text', delta: 'second answer' });
				},
			};

			const chat = new Conversation({ model });

			const session = bind_session_services(
				chat,
				stores,
				'/project',
				tools,
			);

			try {
				expect(chat.messages).toEqual([]);
				expect(
					session.services.list_sessions('partial').map((s) => s.id),
				).toEqual([id]);
				expect(session.services.list_sessions('notfound')).toEqual(
					[],
				);
				session.services.resume_session(id);
				expect(chat.messages.at(-1)?.text).toBe('partial answer');
				expect(seen).toEqual([]);
				await chat.send('follow-up');
				expect(seen.map((message) => message.text)).toEqual([
					'hello',
					'partial answer',
					'follow-up',
				]);
				expect(stores.history.load('/project', id)).toHaveLength(4);
				session.services.new_session();
				expect(chat.messages).toEqual([]);
				expect(session.services.list_sessions()).toHaveLength(1);
				expect(stores.history.list('/other')).toEqual([]);
			} finally {
				session.dispose();
				chat.dispose();
				stores.db.close();
			}
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('saves telemetry with the turn and usage() reads it back for the session and workspace', async () => {
	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'text', delta: 'answer' });
				on_event({
					type: 'request',
					started_at: 1,
					ended_at: 2,
					input_tokens: 10,
					output_tokens: 5,
					cache_read_tokens: 0,
					cache_write_tokens: 0,
					cost_usd: 0.5,
				});
				on_event({
					type: 'tool_end',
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

	const stores = open_stores(':memory:');

	const session = bind_session_services(
		chat,
		stores,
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
		stores.db.close();
		chat.dispose();
	}
});

test('rewriting earlier messages drops the telemetry of the discarded turns', async () => {
	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'text', delta: 'answer' });
				on_event({
					type: 'request',
					started_at: 1,
					ended_at: 2,
					input_tokens: 10,
					output_tokens: 5,
					cache_read_tokens: 0,
					cache_write_tokens: 0,
					cost_usd: 0.5,
				});
			},
		},
	});

	const stores = open_stores(':memory:');

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	try {
		await chat.send('one');
		await chat.send('two');
		expect(session.services.usage('session').totals.turns).toBe(2);
		// Keep the first turn, replace the second.
		chat.messages.splice(
			2,
			2,
			{ role: 'user', text: 'changed' },
			{ role: 'assistant', text: 'no telemetry' },
		);
		expect(session.services.usage('session').totals).toMatchObject({
			turns: 1,
			requests: 1,
		});
	} finally {
		session.dispose();
		stores.db.close();
		chat.dispose();
	}
});

test('a resumed session shows its edits and check where they happened', async () => {
	const stores = open_stores(':memory:');
	const files: Record<string, string> = { 'a.ts': 'one' };

	const model: ChatModel = {
		async reply({ on_event, on_change }) {
			on_event({ type: 'text', delta: 'Before.' });
			await on_change!({ path: 'a.ts', contents: 'two' });
			on_event({ type: 'text', delta: 'After.' });
		},
	};

	const chat = new Conversation({
		model,
		writer: {
			async resolve(path) {
				return { path, review: false };
			},
			async snapshot(path) {
				return files[path] ?? null;
			},
			async write(path, _before, after) {
				files[path] = after;

				return 'applied';
			},
			async remove(path) {
				delete files[path];

				return 'applied';
			},
		},
		checker: async () => ({
			command: 'pnpm test',
			exitCode: 0,
			output: '',
		}),
		check: () => ['pnpm', 'test'],
	});

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	try {
		await chat.send('go');
		const original = chat.messages.at(-1)!.text;
		const [{ id }] = session.services.list_sessions();
		session.services.new_session();
		expect(chat.messages).toEqual([]);
		session.services.resume_session(id);
		const reply = chat.messages.at(-1)!;
		expect(reply.changes).toEqual([
			{
				path: 'a.ts',
				before: 'one',
				after: 'two',
				status: 'applied',
			},
		]);
		expect(reply.check?.exitCode).toBe(0);
		expect(reply.text.trim()).toBe(original.trim());
		expect(reply.text).toContain('Before.\n\n::change(index=0)');
	} finally {
		session.dispose();
		chat.dispose();
		stores.db.close();
	}
});

test('rewinding forgets the telemetry of the dropped turns; a branch starts clean and leaves its parent alone', async () => {
	const files: Record<string, string> = { 'a.ts': 'one' };

	const chat = new Conversation({
		model: {
			async reply({ on_event, on_change }) {
				await on_change!({ path: 'a.ts', contents: 'two' });
				on_event({ type: 'text', delta: 'answer' });
				on_event({
					type: 'request',
					started_at: 1,
					ended_at: 2,
					input_tokens: 10,
					output_tokens: 5,
					cache_read_tokens: 0,
					cache_write_tokens: 0,
					cost_usd: 0.5,
				});
			},
		},
		writer: {
			async resolve(path) {
				return { path, review: false };
			},
			async snapshot(path) {
				return files[path] ?? null;
			},
			async write(path, before, after) {
				if ((files[path] ?? null) !== before) return 'stale';
				files[path] = after;

				return 'applied';
			},
			async remove(path) {
				delete files[path];

				return 'applied';
			},
		},
	});

	const stores = open_stores(':memory:');

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	try {
		await chat.send('one');
		files['a.ts'] = 'one';
		await chat.send('two');
		await chat.send('three');
		const parent = session.services.current_session();
		expect(session.services.usage('session').totals.turns).toBe(3);
		expect(session.services.branch_session(1)).toEqual({
			draft: 'two',
			images: [],
		});
		const branch = session.services.current_session();
		expect(branch).not.toBe(parent);
		expect(chat.messages.map((m) => m.role)).toEqual([
			'user',
			'assistant',
		]);
		expect(chat.messages[1].changes?.[0].status).toBe('applied');
		expect(session.services.usage('session').totals.turns).toBe(0);
		expect(stores.history.load('/project', parent)).toHaveLength(6);
		expect(
			session.services.list_sessions().find((s) => s.id === branch),
		).toMatchObject({ parent_id: parent, parent_turn: 1 });
		session.services.resume_session(parent);
		expect(session.services.usage('session').totals.turns).toBe(3);
		// Rewind two turns of the parent: their telemetry goes, the first stays.
		const { draft } = await chat.rewind(1, { files: true });
		expect(draft).toBe('two');
		expect(chat.messages).toHaveLength(2);
		expect(session.services.usage('session').totals).toMatchObject({
			turns: 1,
			requests: 1,
		});
		expect(stores.history.load('/project', parent)).toHaveLength(2);
		expect(() => session.services.branch_session(5)).toThrow(
			'No turn',
		);
	} finally {
		session.dispose();
		stores.db.close();
		chat.dispose();
	}
});

test('a pinned widget saves its last value on a session switch and resumes as ended', async () => {
	let value = 'one';
	let emit!: (text: string) => void;

	const chat = new Conversation({
		model: {
			async reply({ widgets, on_event }) {
				on_event({ type: 'text', delta: 'Pinned.' });
				await widgets!.watch('thing', {});
			},
		},
		sources: [
			{
				name: 'thing',
				description: 'A thing.',
				args: {},
				start(_args, send) {
					emit = (text) => send({ text, status: 'ok' });
					send({ text: value, status: 'ok' });
				},
			},
		],
	});

	const stores = open_stores(':memory:');

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	try {
		await chat.send('watch');
		const id = session.services.current_session();
		value = 'two';
		emit('two');
		// Leaving the session saves the value it had then and stops the widget.
		session.services.new_session();
		expect(chat.widgets).toEqual([]);
		session.services.resume_session(id);
		const widget = chat.messages[1].widgets![0];
		expect(widget).toMatchObject({
			source: 'thing',
			live: false,
			value: { text: 'two', status: 'ok' },
		});
		expect(chat.messages[1].text).toContain('::widget(id=1)');
		expect(chat.widgets).toEqual([]);
	} finally {
		session.dispose();
		chat.dispose();
		stores.db.close();
	}
});

test('pinned widgets are saved with the session and start again on resume', async () => {
	const sources: WidgetSource[] = [
		{
			name: 'note',
			description: 'A test source.',
			args: {
				text: {
					type: 'string',
					required: true,
					description: 'Text.',
				},
			},
			start(args, emit) {
				emit({ text: args.text, status: 'ok' });
			},
		},
	];

	const stores = open_stores(':memory:');

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'text', delta: 'answer' });
			},
		},
		sources,
	});

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	try {
		chat.watch('note', { text: 'first' });
		chat.watch('note', { text: 'second' });
		await chat.send('hello');
		const id = session.services.current_session();
		expect(stores.history.load_pins('/project', id)).toEqual([
			{ source: 'note', args: { text: 'first' } },
			{ source: 'note', args: { text: 'second' } },
		]);
		// Unpinning is saved too, without a new message.
		chat.unwatch(chat.pinned[0].id);
		session.services.list_sessions();
		expect(stores.history.load_pins('/project', id)).toEqual([
			{ source: 'note', args: { text: 'second' } },
		]);
		session.services.new_session();
		expect(chat.pinned).toEqual([]);
		session.services.resume_session(id);
		expect(
			chat.pinned.map((w) => [w.args.text, w.live, w.value.text]),
		).toEqual([['second', true, 'second']]);
	} finally {
		session.dispose();
		chat.dispose();
		stores.db.close();
	}
});

test('a name given to a session outlives the turn that follows it', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-name-test-'));
	const file = join(dir, 'state.sqlite');

	try {
		const chat = new Conversation({
			model: {
				async reply({ on_event }) {
					on_event({ type: 'text', delta: 'answer' });
				},
			},
		});

		const stores = open_stores(file);

		const session = bind_session_services(
			chat,
			stores,
			'/project',
			tools,
		);

		try {
			await chat.send('what should we build?');
			expect(session.services.list_sessions()[0].title).toBe(
				'what should we build?',
			);

			expect(session.services.rename_session('  PR   review ')).toBe(
				'PR review',
			);
			expect(session.services.session_title()).toEqual({
				title: 'PR review',
				source: 'manual',
			});

			// The save after the next turn reads the name back and keeps it.
			await chat.send('and then?');
			expect(session.services.list_sessions()[0].title).toBe(
				'PR review',
			);
		} finally {
			session.dispose();
			chat.dispose();
			stores.db.close();
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
