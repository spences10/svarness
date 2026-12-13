import { open_context } from '@svarness/context';
import {
	Conversation,
	context_meter,
	model_message,
	view_marker,
	type ChatMessage,
	type ChatModel,
	type WidgetSource,
} from '@svarness/core';
import { memory_writer } from '@svarness/core/testing';
import { open_history } from '@svarness/history';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { choose_model } from './model-choices.ts';
import { capture_reload, reopen_session } from './reload.ts';
import { bind_session_services } from './session-services.svelte.ts';
import { Settings } from './settings/settings.svelte.ts';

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

function launch_models(file: string) {
	const stores = open_stores(file);
	const settings = new Settings(open_settings(stores.db));
	const requests: (typeof settings.session_model.value)[] = [];

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				requests.push(settings.session_model.value);
				on_event({ type: 'text', delta: 'answer' });
			},
		},
	});

	const session = bind_session_services(
		chat,
		{ ...stores, session_model: settings.session_model },
		'/project',
		tools,
	);

	return {
		settings,
		services: session.services,
		requests,
		chat,
		close() {
			session.dispose();
			chat.dispose();
			stores.db.close();
		},
	};
}

test('restarting restores each session’s next request, not the most recently saved default', async () => {
	const dir = await mkdtemp(
		join(tmpdir(), 'svarness-model-session-'),
	);

	const file = join(dir, 'state.sqlite');
	const first = launch_models(file);
	const other = launch_models(file);
	const a = first.services.current_session();
	const b = other.services.current_session();
	const a_model = { provider: 'first', model: 'a', thinking: 'low' };

	const b_model = {
		provider: 'second',
		model: 'b',
		thinking: 'high',
	};

	try {
		try {
			choose_model(first.settings, 'first/a');
			first.settings.set('thinking', 'low');
			choose_model(other.settings, 'second/b');
			other.settings.set('thinking', 'high');
			other.settings.session_model.save_default();
			await first.chat.send('still A');
			expect(first.requests).toEqual([a_model]);
			// The second session is switched away from before its first turn.
			other.services.new_session();
			expect(other.settings.session_model.value).toEqual(b_model);
		} finally {
			first.close();
			other.close();
		}

		const reopened = launch_models(file);

		try {
			reopened.services.resume_session(a);
			await reopened.chat.send('resumed A');
			reopened.services.branch_session(0);
			expect(reopened.settings.session_model.value).toEqual(a_model);
			reopened.services.resume_session(b);
			await reopened.chat.send('resumed B');
			reopened.services.new_session();
			await reopened.chat.send('new default');
			expect(reopened.requests).toEqual([a_model, b_model, b_model]);
		} finally {
			reopened.close();
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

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

test('/reload keeps the live request and replays its rounds once, without saving them', async () => {
	const stores = open_stores(':memory:');
	using _db = stores.db;

	const open = (model: ChatModel) => {
		const conversation = new Conversation({ model });

		const session = bind_session_services(
			conversation,
			stores,
			'/project',
			tools,
		);

		return {
			conversation,
			services: session.services,
			database: 'state.db',
			close() {
				session.dispose();
				conversation.dispose();
			},
		};
	};

	const first = open({
		async reply({ on_event, on_round }) {
			on_event({ type: 'text', delta: view_marker(0) + 'Checking.' });
			on_round!([
				{ role: 'assistant', content: 'Checking.' },
				{ role: 'toolResult', content: 'private result' },
			]);
			on_event({ type: 'text', delta: '\n\nDone.' });
			on_event({
				type: 'request',
				started_at: 1,
				ended_at: 2,
				input_tokens: 30,
				output_tokens: 1,
				cache_read_tokens: 10,
				cache_write_tokens: 0,
				cost_usd: 0,
				context_window: 100,
			});
		},
	});

	await first.conversation.send('inspect');
	const reply = first.conversation.messages[1];
	reply.views = [{ name: 'example', template: 'test', data: null }];
	const breakdown = { used: 40, estimated: 39, parts: [] };
	first.services.context_breakdown = () => breakdown;
	const resume = capture_reload(first);
	first.close();
	const saved = stores.history.load('/project', resume.id)!;
	expect(saved[1].tool_context).toBeUndefined();
	expect(JSON.stringify(saved)).not.toContain('private result');

	let seen: readonly ChatMessage[] = [];

	const next = open({
		async reply({ messages }) {
			seen = messages;
		},
	});

	try {
		// A copied database or a rewritten turn can have the same session id.
		for (const other of [
			{ ...resume, database: 'another.db' },
			{
				...resume,
				messages: [{ ...resume.messages[0], text: 'other' }, reply],
			},
		]) {
			expect(reopen_session(other, stores.history, next)).toBe(true);
			expect(
				next.conversation.messages[1].tool_context,
			).toBeUndefined();
			expect(
				context_meter(next.conversation.messages),
			).toBeUndefined();
		}

		expect(reopen_session(resume, stores.history, next)).toBe(true);
		expect(context_meter(next.conversation.messages)).toMatchObject({
			percent: 40,
		});
		expect(next.services.context_breakdown?.()).toEqual(breakdown);
		expect(next.services.usage('session').totals.requests).toBe(1);
		expect(seen).toEqual([]);
		await next.conversation.send('follow-up');
		expect(seen[1]).toEqual(model_message(reply));
		expect(seen[1].text).toContain('Done.');
		expect(seen[1].text).not.toContain('Checking.');
		next.services.new_session();
		expect(next.services.context_breakdown?.()).toBeUndefined();
		next.services.resume_session(resume.id);
		expect(
			next.conversation.messages[1].tool_context,
		).toBeUndefined();
		expect(context_meter(next.conversation.messages)).toBeUndefined();
	} finally {
		next.close();
	}
});

// Each turn writes its prompt to a.ts and reports one request and one read.
function tracked_session() {
	const { files, writer } = memory_writer();

	const chat = new Conversation({
		writer,
		model: {
			async reply({ messages, on_change, on_event }) {
				await on_change!({
					path: 'a.ts',
					contents: messages.at(-1)!.text,
				});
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

	onTestFinished(() => {
		session.dispose();
		chat.dispose();
		stores.db.close();
	});

	return {
		chat,
		files,
		services: session.services,
		history: stores.history,
	};
}

test('saves telemetry with the turn and usage() reads it back for the session and workspace', async () => {
	const { chat, services } = tracked_session();
	await chat.send('hello');

	for (const scope of ['session', 'workspace'] as const) {
		const { totals, tools: top } = services.usage(scope);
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
});

test('rewriting earlier messages drops the telemetry of the discarded turns', async () => {
	const { chat, services } = tracked_session();
	await chat.send('one');
	await chat.send('two');
	expect(services.usage('session').totals.turns).toBe(2);
	// Keep the first turn, replace the second.
	chat.messages.splice(
		2,
		2,
		{ role: 'user', text: 'changed' },
		{ role: 'assistant', text: 'no telemetry' },
	);
	expect(services.usage('session').totals).toMatchObject({
		turns: 1,
		requests: 1,
		tools: 1,
	});
});

function recording_session(
	model: ChatModel,
	report?: () => Promise<string>,
) {
	const stores = open_stores(':memory:');
	const { writer } = memory_writer();
	const chat = new Conversation({ model, writer, report });

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	const id = session.services.current_session();
	const saved = () => stores.history.load('/project', id);
	let closed = false;

	function close() {
		if (closed) return;
		closed = true;

		try {
			session.dispose();
		} finally {
			chat.dispose();
		}
	}

	onTestFinished(() => {
		try {
			close();
		} finally {
			stores.db.close();
		}
	});

	return {
		chat,
		close,
		saved,
		db: stores.db,
		services: session.services,
	};
}

test('a reply and its steered edit are saved while the extension report is still pending', async () => {
	const started = Promise.withResolvers<void>();
	const report = Promise.withResolvers<string>();

	const { chat, saved } = recording_session(
		{
			async reply({ on_change, on_event, steer }) {
				await on_change!({ path: 'a.ts', contents: 'new' });
				steer!();
				on_event({ type: 'text', delta: 'Finished.' });
			},
		},
		() => {
			started.resolve();

			return report.promise;
		},
	);

	const turn = chat.send('edit');
	chat.enqueue('also this', undefined, 'steer');
	await started.promise;
	expect(saved()?.map((m) => m.text)).toEqual([
		'edit',
		'_Created `a.ts`._',
		'also this',
		'Finished.',
	]);
	report.resolve('No diagnostics.');
	await turn;
	expect(saved()?.at(-1)?.text).toContain('No diagnostics.');
});

test('quitting mid-reply saves the visible text as stopped without waiting for the model', async () => {
	const gate = Promise.withResolvers<void>();

	const { chat, close, saved } = recording_session({
		async reply({ on_event }) {
			on_event({ type: 'text', delta: 'Partial' });
			await gate.promise;
			on_event({ type: 'text', delta: 'late' });
		},
	});

	const turn = chat.send('hello');
	close();
	gate.resolve();
	await turn;
	expect(saved()?.map((m) => m.text)).toEqual([
		'hello',
		'Partial\n\n_Stopped._',
	]);
});

const answered: ChatModel = {
	async reply({ on_event }) {
		on_event({ type: 'text', delta: 'answer' });
	},
};

test('a failed autosave is visible, prevents switching and is retried without losing the turn', async () => {
	const { chat, db, saved, services } = recording_session(answered);
	db.exec('PRAGMA query_only = ON');
	await chat.send('hello');
	expect(services.save_error?.()).toContain('Session save failed');
	expect(() => services.new_session()).toThrow('Session save failed');
	expect(chat.messages).toHaveLength(2);
	db.exec('PRAGMA query_only = OFF');
	services.list_sessions();
	expect(services.save_error?.()).toBeUndefined();
	expect(saved()?.at(-1)?.text).toBe('answer');
});

test('a failed final save reaches the caller even after a failed autosave', async () => {
	const { chat, db, close } = recording_session(answered);
	db.exec('PRAGMA query_only = ON');
	await chat.send('hello');
	expect(() => close()).toThrow('Session save failed');
});

test('a resumed session shows edits where they happened, including a saved check from an older session', async () => {
	const stores = open_stores(':memory:');
	const { writer } = memory_writer({ 'a.ts': 'one' });

	const model: ChatModel = {
		async reply({ on_event, on_change }) {
			on_event({ type: 'text', delta: 'Before.' });
			await on_change!({ path: 'a.ts', contents: 'two' });
			on_event({ type: 'text', delta: 'After.' });
		},
	};

	const chat = new Conversation({ model, writer });

	const session = bind_session_services(
		chat,
		stores,
		'/project',
		tools,
	);

	try {
		await chat.send('go');
		const legacy = chat.messages.at(-1)!;
		legacy.check = { command: 'pnpm test', exitCode: 0, output: '' };
		legacy.text += '\n\n::check\n\n';
		const original = legacy.text;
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
	const { chat, files, services, history } = tracked_session();

	for (const text of ['one', 'two', 'three']) await chat.send(text);
	const parent = services.current_session();
	expect(services.usage('session').totals.turns).toBe(3);
	expect(services.branch_session(1)).toEqual({
		draft: 'two',
		images: [],
	});
	const branch = services.current_session();
	expect(branch).not.toBe(parent);
	expect(chat.messages.map((m) => m.role)).toEqual([
		'user',
		'assistant',
	]);
	expect(chat.messages[1].changes?.[0].status).toBe('applied');
	expect(services.usage('session').totals.turns).toBe(0);
	expect(history.load('/project', parent)).toHaveLength(6);
	expect(
		services.list_sessions().find((s) => s.id === branch),
	).toMatchObject({ parent_id: parent, parent_turn: 1 });
	expect(files['a.ts']).toBe('three');

	services.resume_session(parent);
	expect(services.usage('session').totals.turns).toBe(3);
	const { draft } = await chat.rewind(1, { files: true });
	expect(draft).toBe('two');
	expect(files['a.ts']).toBe('one');
	expect(chat.messages).toHaveLength(2);
	expect(services.usage('session').totals).toMatchObject({
		turns: 1,
		requests: 1,
		tools: 1,
	});
	expect(history.load('/project', parent)).toHaveLength(2);
	expect(() => services.branch_session(5)).toThrow('No turn');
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
