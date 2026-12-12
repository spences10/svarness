import { Conversation, type ChatModel } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { Settings } from '../settings/settings.svelte.ts';
import { core_commands, parse_command } from './commands.ts';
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

test('a command keeps spaces and line breaks within its arguments', () => {
	expect(
		parse_command('  /name\tfirst  line\nsecond  '),
	).toMatchObject({
		command: { id: 'name' },
		name: 'name',
		args: 'first  line\nsecond',
	});
});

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
	expect(page_commands(chat, true).map((c) => c.label)).toEqual([
		'/agents',
	]);
	expect(listed.find((c) => c.id === 'check')).toMatchObject({
		label: '/check',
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

test('a message result becomes notice parts', async () => {
	const chat = new Conversation({ model: idle_model });

	const outcome = await run_page_command('/tools', {
		chat,
		settings: new Settings(),
	});

	if (outcome.kind !== 'message') throw new Error('Not a message.');
	expect(outcome.notice.length).toBeGreaterThan(1);
	expect(outcome.notice[0][0].text).toContain('Tools the model');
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

	const deps = { chat, settings: new Settings() };
	const outcome = await run_page_command('/new', deps);
	expect(outcome).toEqual({ kind: 'queued' });
	chat.enqueue('after');
	const taken = chat.queue.take(chat.queue.items[0].id)!;
	await run_page_command(taken.text, deps, taken.before);
	chat.enqueue('next');
	expect(chat.queue.items.map((i) => [i.text, i.kind])).toEqual([
		['/new', 'command'],
		['after', 'message'],
		['next', 'message'],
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
