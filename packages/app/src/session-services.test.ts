import {
	Conversation,
	context_meter,
	model_message,
	view_marker,
	type ChatMessage,
	type ChatModel,
	type ConversationOptions,
	type WidgetSource,
} from '@svarness/core';
import { memory_writer } from '@svarness/core/testing';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { choose_model } from './model-choices.ts';
import { open_session_stores } from './open-stores.ts';
import { capture_reload, reopen_session } from './reload.ts';
import { bind_session_services } from './session-services.svelte.ts';
import { SessionModel } from './settings/session-model.svelte.ts';
import { Settings } from './settings/settings.svelte.ts';

function open_stores(path: string) {
	const db = open_database(path);

	return {
		db,
		...open_session_stores(
			db,
			() => false,
			(text) => text,
		),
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

test('a fresh launch restores the request and replays completed rounds once', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-replay-'));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	const database = join(dir, 'state.db');

	const open = (model: ChatModel) => {
		const stores = open_stores(database);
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
			database,
			history: stores.history,
			close() {
				session.dispose();
				conversation.dispose();
				stores.db.close();
			},
		};
	};

	const breakdown = { used: 364_774, estimated: 360_000, parts: [] };

	const request = {
		type: 'request' as const,
		started_at: 1,
		ended_at: 2,
		input_tokens: 1284,
		output_tokens: 162,
		cache_read_tokens: 363_490,
		cache_write_tokens: 0,
		cost_usd: 0,
		context_window: 872_000,
	};

	const first = open({
		breakdown: () => breakdown,
		async reply({ on_event, on_round }) {
			on_event({ type: 'text', delta: view_marker(0) + 'Checking.' });
			on_round!([
				{
					role: 'assistant',
					content: [
						{ type: 'text', text: 'Checking.' },
						{
							type: 'toolCall',
							id: 'a',
							name: 'read',
							arguments: { path: 'a.ts' },
						},
					],
				},
				{
					role: 'toolResult',
					toolCallId: 'a',
					toolName: 'read',
					content: [{ type: 'text', text: 'private result' }],
				},
			]);
			on_event({ type: 'text', delta: '\n\nDone.' });
			on_event(request);
		},
	});

	await first.conversation.send('inspect');
	const reply = first.conversation.messages[1];
	reply.views = [{ name: 'example', template: 'test', data: null }];
	const id = first.services.current_session();
	first.close();

	let seen: readonly ChatMessage[] = [];

	const next = open({
		async reply({ messages, on_event }) {
			seen = messages;
			on_event({ ...request, input_tokens: 10_000, ended_at: 3 });
		},
	});

	try {
		next.services.resume_session(id);
		expect(next.services.list_sessions('private result')).toEqual([]);
		expect(context_meter(next.conversation.messages)).toMatchObject({
			used: 364_774,
			window: 872_000,
			percent: 42,
		});
		expect(next.services.context_breakdown?.()).toEqual(breakdown);
		expect(next.services.usage('session').totals.requests).toBe(1);
		expect(seen).toEqual([]);
		await next.conversation.send('follow-up');
		expect(seen[1]).toEqual(model_message(reply));
		expect(seen[1].text).toContain('Done.');
		expect(seen[1].text).not.toContain('Checking.');
		const resume = capture_reload(next);
		next.services.new_session();
		expect(next.services.context_breakdown?.()).toBeUndefined();
		expect(context_meter(next.conversation.messages)).toBeUndefined();
		expect(reopen_session(resume, next.history, next)).toBe(true);
		expect(context_meter(next.conversation.messages)?.used).toBe(
			373_490,
		);
		expect(next.services.usage('session').totals.requests).toBe(2);
		expect(model_message(next.conversation.messages[1])).toEqual(
			seen[1],
		);
	} finally {
		next.close();
	}
});

test('resume keeps only uncompacted rounds, with secrets masked on disk', async () => {
	let sent: readonly ChatMessage[] = [];

	const { chat, services, saved } = recording_session({
		model: {
			async reply({ messages, on_round, on_event }) {
				sent = messages;
				const id = messages.at(-1)!.text;
				on_round!([
					{
						role: 'assistant',
						content: [
							{
								type: 'toolCall',
								id,
								name: 'inspect',
								arguments: { api_key: 'argument-credential' },
							},
						],
					},
					{
						role: 'toolResult',
						toolCallId: id,
						toolName: 'inspect',
						content: [
							{
								type: 'text',
								text: `${id} evidence\npassword=result-credential`,
							},
						],
					},
				]);
				on_event({ type: 'text', delta: 'Done.' });
				on_event({
					type: 'request',
					started_at: 10,
					ended_at: 11,
					input_tokens: 800,
					cache_read_tokens: 0,
					cache_write_tokens: 0,
					output_tokens: 1,
					context_window: 1000,
					cost_usd: 0,
				});
			},
			plan_compaction: () => ({
				from: 0,
				at: 2,
				tokens_before: 800,
				tokens_removed: 600,
			}),
			async summarize() {
				return { summary: 'Earlier findings', tokens: 10 };
			},
		},
	});

	const id = services.current_session();
	await chat.send('old');
	await chat.send('recent');
	services.flush_session!();
	expect(JSON.stringify(saved())).toContain('old evidence');
	expect(JSON.stringify(saved())).not.toContain('-credential');
	expect(JSON.stringify(chat.messages[1].tool_context)).toContain(
		'result-credential',
	);
	await chat.compact();
	services.new_session();
	expect(JSON.stringify(saved())).not.toContain('old evidence');
	services.resume_session(id);
	expect(context_meter(chat.messages)?.used).toBe(210);
	await chat.send('continue');
	expect(sent[0].text).toContain('Earlier findings');
	expect(JSON.stringify(sent)).toContain('recent evidence');
	expect(JSON.stringify(sent)).not.toMatch(
		/old evidence|-credential/,
	);
});

// Each turn writes its prompt to a.ts and reports one request and one read.
function tracked_session() {
	const { files, writer } = memory_writer();

	const session = recording_session({
		writer,
		sources: [note],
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

	return { ...session, files };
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

function recording_session(options: ConversationOptions) {
	const stores = open_stores(':memory:');
	onTestFinished(() => stores.db.close());
	const chat = new Conversation(options);
	const session_model = new SessionModel();

	const session = bind_session_services(
		chat,
		{ ...stores, session_model },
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

	// An explicit close flushes the final turn but leaves SQLite readable until teardown.
	onTestFinished(close);

	return {
		chat,
		close,
		saved,
		session_model,
		on_saved: session.on_saved,
		telemetry: stores.telemetry,
		history: stores.history,
		db: stores.db,
		services: session.services,
	};
}

test('a reply and its steered edit are saved while the extension report is still pending', async () => {
	const started = Promise.withResolvers<void>();
	const report = Promise.withResolvers<string>();

	const { chat, saved } = recording_session({
		writer: memory_writer().writer,
		model: {
			async reply({ on_change, on_event, steer }) {
				await on_change!({ path: 'a.ts', contents: 'new' });
				steer!();
				on_event({ type: 'text', delta: 'Finished.' });
			},
		},
		report() {
			started.resolve();

			return report.promise;
		},
	});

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
		model: {
			async reply({ on_event }) {
				on_event({ type: 'text', delta: 'Partial' });
				await gate.promise;
				on_event({ type: 'text', delta: 'late' });
			},
		},
	});

	const turn = chat.send('hello');
	close();
	const stopped = saved();
	expect(stopped?.map((m) => m.text)).toEqual([
		'hello',
		'Partial\n\n_Stopped._',
	]);
	gate.resolve();
	await turn;
	expect(saved()).toEqual(stopped);
});

const answered: ChatModel = {
	async reply({ on_event }) {
		on_event({ type: 'text', delta: 'answer' });
	},
};

async function failed_autosave() {
	const session = recording_session({ model: answered });
	session.db.exec('PRAGMA query_only = ON');
	await session.chat.send('hello');
	expect(session.services.save_error?.()).toContain(
		'Session save failed',
	);

	return session;
}

test('a failed autosave is visible, prevents switching and is retried without losing the turn', async () => {
	const { chat, db, saved, services } = await failed_autosave();
	expect(() => services.new_session()).toThrow('Session save failed');
	expect(chat.messages).toHaveLength(2);
	db.exec('PRAGMA query_only = OFF');
	services.list_sessions();
	expect(services.save_error?.()).toBeUndefined();
	expect(saved()?.at(-1)?.text).toBe('answer');
});

test('a failed final save reaches the caller even after a failed autosave', async () => {
	const { close } = await failed_autosave();
	expect(() => close()).toThrow('Session save failed');
});

test('a resumed session shows edits where they happened, including a saved check from an older session', async () => {
	const { chat, services } = recording_session({
		writer: memory_writer({ 'a.ts': 'one' }).writer,
		model: {
			async reply({ on_event, on_change }) {
				on_event({ type: 'text', delta: 'Before.' });
				await on_change!({ path: 'a.ts', contents: 'two' });
				on_event({ type: 'text', delta: 'After.' });
			},
		},
	});

	await chat.send('go');
	const legacy = chat.messages.at(-1)!;
	legacy.check = { command: 'pnpm test', exitCode: 0, output: '' };
	legacy.text += '\n\n::check\n\n';
	const original = legacy.text;
	const [{ id }] = services.list_sessions();
	services.new_session();
	expect(chat.messages).toEqual([]);
	services.resume_session(id);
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

test('an inline widget saves its last value on a session switch and resumes as ended', async () => {
	let emit!: (text: string) => void;

	const { chat, services } = recording_session({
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
					emit('one');
				},
			},
		],
	});

	await chat.send('watch');
	const id = services.current_session();
	emit('two');
	// Leaving the session saves the value it had then and stops the widget.
	services.new_session();
	expect(chat.widgets).toEqual([]);
	services.resume_session(id);
	const widget = chat.messages[1].widgets![0];
	expect(widget).toMatchObject({
		source: 'thing',
		live: false,
		value: { text: 'two', status: 'ok' },
	});
	expect(chat.messages[1].text).toContain('::widget(id=1)');
	expect(chat.widgets).toEqual([]);
});

const note: WidgetSource = {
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
};

const reject_pins = `
	CREATE TEMP TRIGGER reject_pins AFTER UPDATE OF pins_json ON sessions
	BEGIN SELECT RAISE(ABORT, 'pin write failed'); END;
`;

test('a failed pin write rolls back the whole save and retry notifies hooks once after commit', async () => {
	const {
		chat,
		db,
		history,
		on_saved,
		saved,
		services,
		session_model,
		telemetry,
	} = tracked_session();

	const id = services.current_session();
	const selection = () => history.selection.load('/project', id);
	const usage = () => telemetry.usage('/project', id).totals;
	let saves = 0;

	on_saved(() => {
		saves++;
		// A new top-level transaction can only begin after the save commits.
		db.exec('BEGIN; COMMIT');
	});

	db.exec(reject_pins);
	chat.watch('note', { text: 'keep' });
	await chat.send('hello');
	expect(services.save_error?.()).toContain('pin write failed');
	db.exec('DROP TRIGGER reject_pins');
	expect(saved()).toBeUndefined();
	expect(selection()).toBeUndefined();
	expect(usage()).toMatchObject({ requests: 0, tools: 0 });
	expect(history.load_pins('/project', id)).toEqual([]);
	expect(saves).toBe(0);

	services.flush_session!();
	expect(services.save_error?.()).toBeUndefined();
	expect(saved()?.at(-1)?.text).toContain('answer');
	expect(selection()).toEqual(session_model.value);
	expect(usage()).toMatchObject({ requests: 1, tools: 1 });
	expect(history.load_pins('/project', id)).toEqual(chat.pins());
	expect(saves).toBe(1);
	services.flush_session!();
	expect(saves).toBe(1);
});

test('retrying a failed rewrite drops usage relative to the last committed transcript', async () => {
	const { chat, db, history, saved, services, telemetry } =
		tracked_session();

	const id = services.current_session();
	const widget = chat.watch('note', { text: 'original' });
	await chat.send('hello');
	const original = saved();
	const pins = chat.pins();

	db.exec(reject_pins);
	chat.messages[1] = { role: 'assistant', text: 'replacement' };
	chat.unwatch(widget.id);
	expect(() => services.flush_session!()).toThrow('pin write failed');
	db.exec('DROP TRIGGER reject_pins');
	expect(saved()).toEqual(original);
	expect(history.load_pins('/project', id)).toEqual(pins);
	expect(telemetry.usage('/project', id).totals.requests).toBe(1);

	services.flush_session!();
	expect(saved()?.at(-1)?.text).toBe('replacement');
	expect(history.load_pins('/project', id)).toEqual([]);
	expect(telemetry.usage('/project', id).totals.requests).toBe(0);
});

test('pinned widgets are saved with the session and start again on resume', async () => {
	const { chat, services, history } = recording_session({
		model: answered,
		sources: [note],
	});

	chat.watch('note', { text: 'first' });
	chat.watch('note', { text: 'second' });
	await chat.send('hello');
	const id = services.current_session();
	expect(history.load_pins('/project', id)).toEqual([
		{ source: 'note', args: { text: 'first' } },
		{ source: 'note', args: { text: 'second' } },
	]);
	// Unpinning is saved too, without a new message.
	chat.unwatch(chat.pinned[0].id);
	services.list_sessions();
	expect(history.load_pins('/project', id)).toEqual([
		{ source: 'note', args: { text: 'second' } },
	]);
	services.new_session();
	expect(chat.pinned).toEqual([]);
	services.resume_session(id);
	expect(
		chat.pinned.map((w) => [w.args.text, w.live, w.value.text]),
	).toEqual([['second', true, 'second']]);
});

test('a name given to a session outlives the turn that follows it', async () => {
	const { chat, services } = recording_session({ model: answered });
	await chat.send('what should we build?');
	expect(services.list_sessions()[0].title).toBe(
		'what should we build?',
	);
	expect(services.rename_session('  PR   review ')).toBe('PR review');
	expect(services.session_title()).toEqual({
		title: 'PR review',
		source: 'manual',
	});

	await chat.send('and then?');
	expect(services.list_sessions()[0].title).toBe('PR review');
});
