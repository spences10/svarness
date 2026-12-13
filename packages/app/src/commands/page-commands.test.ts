import { Conversation, type ChatModel } from '@svarness/core';
import { notice_text } from '@svarness/view';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { Settings } from '../settings/settings.svelte.ts';
import { open_test_session } from '../test/session.ts';
import { core_commands } from './commands.ts';
import { page_commands, run_page_command } from './page-commands.ts';

const idle_model: ChatModel = { async reply() {} };

// A model whose reply waits, so the conversation stays busy.
function busy_chat() {
	let release!: () => void;

	const chat = new Conversation({
		model: {
			reply: () => new Promise<void>((done) => (release = done)),
		},
	});

	const turn = chat.send('go');

	return { chat, finish: () => (release(), turn) };
}

test('the page lists the core commands declared for it, in the terminal order', () => {
	const chat = new Conversation({ model: idle_model });

	const declared = core_commands
		.filter(
			(c) =>
				'action' in c.web &&
				['command', 'agent_view'].includes(c.web.action),
		)
		.map((c) => c.id);

	const listed = page_commands(chat);
	expect(listed.map((c) => c.id)).toEqual(declared);
	expect(listed.find((c) => c.id === 'name')).toMatchObject({
		label: '/name',
		args: true,
	});
	expect(listed.find((c) => c.id === 'tools')?.args).toBe(false);

	for (const id of ['login', 'rewind', 'settings', 'web'])
		expect(listed.map((c) => c.id)).not.toContain(id);
});

test('a command that changes the conversation says it waits while a reply runs', async () => {
	const { chat, finish } = busy_chat();
	const compact = page_commands(chat).find((c) => c.id === 'compact');
	expect(compact?.description).toContain('after the reply');
	await finish();
});

test('/session puts the current messaging ID on its own line, even before the first turn', async () => {
	const {
		chat,
		session: { services },
		close,
	} = open_test_session();

	onTestFinished(close);
	const settings = new Settings();

	async function identity() {
		const result = await run_page_command('/session', {
			chat,
			settings,
			services,
		});

		if (result.kind !== 'message')
			throw new Error('Expected a session ID.');

		return notice_text(result.notice).split('\n');
	}

	const id = services.current_session();
	expect(await identity()).toContain(id);
	services.rename_session('Review');
	expect(await identity()).toEqual([
		'Session ID',
		id,
		'Name · Review',
		'Workspace · /project',
	]);
	services.new_session();
	expect(await identity()).not.toContain(id);
	expect(await identity()).toContain(services.current_session());
});

test('a message result becomes notice parts', async () => {
	const chat = new Conversation({ model: idle_model });

	const outcome = await run_page_command('/tools', {
		chat,
		settings: new Settings(),
	});

	if (outcome.kind !== 'message') throw new Error('Not a message.');
	expect(outcome.notice.length).toBeGreaterThan(1);
	expect(outcome.notice[0]).toMatchObject([
		{ text: expect.stringContaining('Tools the model') },
	]);
});

test('a command that fails throws its message', async () => {
	const chat = new Conversation({ model: idle_model });

	await expect(
		run_page_command('/pin', { chat, settings: new Settings() }),
	).rejects.toThrow('Usage: /pin');
});

test('commands that open a picker or panel, extension commands and unknown ones are refused', async () => {
	const chat = new Conversation({ model: idle_model });
	const deps = { chat, settings: new Settings() };

	for (const text of ['/settings', '/login', '/rewind'])
		await expect(run_page_command(text, deps)).rejects.toThrow(
			'runs in the terminal',
		);

	for (const text of ['/nope', '/'])
		await expect(run_page_command(text, deps)).rejects.toThrow(
			'Unknown command',
		);
});

test('while a reply runs a changing command is queued, not run', async () => {
	const { chat, finish } = busy_chat();

	const outcome = await run_page_command('/new', {
		chat,
		settings: new Settings(),
	});

	expect(outcome).toEqual({ kind: 'queued' });
	expect(chat.queue.items.map((i) => [i.text, i.kind])).toEqual([
		['/new', 'command'],
	]);
	await finish();
});

test('a command that does not change the conversation runs while a reply runs', async () => {
	const { chat, finish } = busy_chat();

	const outcome = await run_page_command('/tools', {
		chat,
		settings: new Settings(),
	});

	expect(outcome.kind).toBe('message');
	await finish();
});
