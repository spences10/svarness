import {
	extension_session,
	type CommandSession,
} from '@svarness/app/extensions/session';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { ChatModel, ToolHooks } from '@svarness/domain';
import { run_call } from '@svarness/model';
import { coordinator, preview_chars } from '@svarness/team';
import { until } from '@svarness/test-support';
import { dirname } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { recorded_team, room_host } from '../../test/room.ts';
import { test_models } from '../../test/settings.ts';
import {
	agents,
	extension_tools,
	start_extensions,
	extensions,
} from '../index.ts';
import { TeamSlot } from './index.ts';

const workflows = extensions.filter(({ id }) => id === 'workflow');

function command_host(hooks?: ToolHooks, model?: ChatModel) {
	const {
		chat,
		session: { services },
		stores: { observability },
		close,
	} = open_test_session(model);

	const team = new TeamSlot();
	const settings = new Settings();
	onTestFinished(() => {
		team.team?.dispose();
		team.peers?.close();
		close();
	});

	return {
		chat,
		team,
		services,
		deliveries: () =>
			observability.delivery_report({
				workspace: services.workspace,
				session_id: services.current_session(),
			}).deliveries,
		settings,
		open: (workflows?: CommandSession['workflows']) =>
			extension_session(
				{
					chat,
					settings,
					run_call,
					team,
					workflows,
					session: () => services.current_session(),
					hooks: () => hooks,
				},
				services.session_signal!(),
			),
	};
}

test('tool names are reserved before binding; spawn follows model changes and team shutdown', async () => {
	const runtime = start_extensions({ cwd: '', auth_path: '' }, [
		agents,
		...workflows,
	]);

	const { found } = runtime.user;
	onTestFinished(() => found.dispose());
	await runtime.user.ready;
	expect(found.failed).toEqual([]);
	expect(extension_tools(runtime)).toEqual([]);

	const reserved = ['session_send'];

	if (workflows.length) reserved.push('workflow', 'workflow_advice');

	for (const name of reserved)
		await expect(
			found.register((api) =>
				api.register_tool_source([name], () => []),
			),
		).rejects.toThrow(`Tool name "${name}" is already taken.`);

	let choices = 'First model';
	runtime.team!.bind(
		{ parent: { model: { async reply() {} } } },
		() => choices,
	);

	const spawn = () =>
		extension_tools(runtime).find(
			(tool) => tool.name === 'agent_spawn',
		)!;

	expect(spawn().description).toContain(choices);
	choices = 'Second model';
	const current = spawn();
	expect(current.description).toContain(choices);
	found.dispose();
	expect(
		await current.run(
			{ name: 'late', task: 'late' },
			new AbortController().signal,
		),
	).toMatchObject({
		is_error: true,
		text: expect.stringContaining('shut down'),
	});
});

test('agent ports share the team queue, tool checks, mailbox and hooks', async () => {
	const { team, open } = command_host({
		async before({ name, input }) {
			if (name === 'agent_spawn' && input.name === 'blocked')
				return 'Not allowed';
		},
		async after({ name }, result) {
			if (name === 'agent_read')
				return result.text.replace('sensitive', 'masked');
		},
	});

	const gate = Promise.withResolvers<void>();

	const model: ChatModel = {
		async reply({ messages, on_event }) {
			await gate.promise;
			on_event({
				type: 'text',
				delta: `reported ${messages.at(-1)?.text}`,
			});
		},
	};

	team.bind({ parent: { model }, limit: () => 1 });
	const agents = open().agents!;

	const spawn = (name: string) =>
		agents.spawn({ name, task: 'sensitive' });

	await expect(spawn('blocked')).rejects.toThrow('Not allowed');
	await expect(spawn('not valid')).rejects.toThrow(
		'Invalid agent_spawn',
	);
	await expect(
		agents.spawn({
			name: 'other',
			task: 'task',
			workspace: 'unknown',
		}),
	).rejects.toThrow('No sandbox provider');
	await expect(spawn('one')).resolves.toContain('running');
	await expect(spawn('two')).resolves.toContain('queued');
	await agents.stop('two');
	expect(agents.list()).toMatchObject([
		{ name: 'one', status: 'running' },
		{ name: 'two', status: 'stopped' },
	]);
	gate.resolve();
	expect(await agents.wait(['one'], 1)).toContain(
		'reported sensitive',
	);
	expect(await agents.read('m1')).toContain('reported masked');
	await agents.send('one', 'follow up');
	expect(await agents.wait()).toContain('reported follow up');
});

test('switching sessions while a hook waits prevents dispatch after it resolves', async () => {
	const gate = Promise.withResolvers<void>();

	const { team, open, services } = command_host({
		async before() {
			await gate.promise;

			return undefined;
		},
	});

	team.bind({ parent: { model: { async reply() {} } } });

	const started = open().agents!.spawn({
		name: 'late',
		task: 'late',
	});

	services.new_session();
	gate.resolve();
	await expect(started).rejects.toThrow();
	expect(team.team!.agents).toHaveLength(0);
});

test('a saved queued message is unconfirmed after interruption, not a fresh delivery', async () => {
	const { slot, chat, services, start } = await recorded_team();
	chat.queue_paused = () => true;
	services.rename_session('interrupted');
	slot.saves!.mail_history.save({
		id: 'm18',
		from: 'worker',
		to: coordinator,
		time: 42,
		kind: 'result',
		text: 'before exit',
		deliveries: [{ recipient: coordinator, outcome: 'queued' }],
	});
	start();
	const team = slot.team!;
	expect(team.mailbox.get('m18')?.deliveries).toEqual([
		{ recipient: coordinator, outcome: 'unconfirmed' },
	]);
	expect(
		team.post('worker', { kind: 'status', text: 'new' }).id,
	).toBe('m19');
	expect(chat.queue.items).toEqual([]);
});

test('a coordinator recovers its own mail twice without delivering it or restarting agents', async () => {
	const { slot, chat, services, start, turns } =
		await recorded_team();

	chat.queue_paused = () => true;

	const first = services.current_session();
	const team = slot.team!;
	const asker = team.spawn({ name: 'asker', task: 'ask' });
	await until(() => asker.status === 'idle');
	const long = 'x'.repeat(preview_chars + 100);

	const question = team.post('asker', {
		kind: 'question',
		text: long,
	});

	const signal = new AbortController().signal;
	expect(await team.wait(undefined, 0, signal)).toHaveLength(2);
	await chat.send('begin');
	services.flush_session!();
	const agent_id = slot.saves!.session_of('asker');

	const reply = team.post(coordinator, {
		kind: 'message',
		reply_to: question.id,
		text: 'answer',
	});

	await until(() => asker.status === 'idle');
	expect(chat.queue.items).toHaveLength(1);
	services.new_session();
	expect(chat.queue.items).toHaveLength(0);
	expect(slot.saves!.saved_status(agent_id, 'asker')).toBe('idle');

	const late = team.post('asker', {
		kind: 'message',
		text: 'arrived later',
	});

	expect(chat.queue.items).toHaveLength(0);
	expect(slot.team!.mailbox.messages).toEqual([]);
	services.resume_session(first);
	expect(slot.team!.agent('asker')).toBe(asker);
	expect(slot.team!.mailbox.get(late.id)?.text).toBe('arrived later');

	const read = (id: string) =>
		slot
			.tools()
			.find((tool) => tool.name === 'agent_read')!
			.run({ id }, signal);

	for (const id of ['m6', 'm7']) {
		start();
		services.resume_session(first);
		const resumed = slot.team!;
		expect(resumed.agents).toEqual([]);
		expect(await resumed.wait(undefined, 0, signal)).toEqual([]);
		expect(resumed.mailbox.get(question.id)).toMatchObject({
			...question,
			deliveries: [{ recipient: coordinator, outcome: 'inbox' }],
		});
		expect((await read(question.id)).text).toContain(long);
		expect((await read(reply.id)).text).toContain('in reply to m2');
		expect((await read(reply.id)).text).toContain('asker: steer');
		expect((await read('m4')).text).toContain('unconfirmed');
		expect(
			resumed.post('system', { kind: 'status', text: 'quiet' }).id,
		).toBe(id);
		expect(chat.queue.items).toEqual([]);
		expect(turns()).toBe(2);
	}

	const replacement = slot.team!.spawn({
		name: 'asker',
		task: 'other work',
	});

	expect(() =>
		slot.team!.post(coordinator, {
			kind: 'message',
			reply_to: question.id,
			text: 'wrong agent',
		}),
	).toThrow('no longer available');
	expect(replacement.conversation.queue.items).toEqual([]);
});

function connected(model?: ChatModel) {
	const { chat, team, open, services, deliveries } = command_host(
		undefined,
		model,
	);

	team.connect(chat, services);

	return { chat, services, open, session: open(), deliveries };
}

test('room discovery respects denials and rewrites of a large session list', async () => {
	const host = await room_host();
	const command = host.extensions.user.command_host!;
	const signal = host.services.session_signal!();

	const targets = () =>
		host.extensions.rooms!.mentions.targets(false, signal);

	host.connect();

	const peers = Array.from({ length: 10 }, (_, i) => ({
		id: crypto.randomUUID(),
		name: 'reviewer-' + i,
		workspace: '/' + 'x'.repeat(4000),
	}));

	const list = host.slot
		.tools()
		.find((tool) => tool.name === 'session_list')!;

	host.slot.peers!.tools = () => [
		{ ...list, run: async () => ({ text: JSON.stringify(peers) }) },
	];
	command.hooks = () => ({ before: async () => 'hidden' });
	expect(await targets()).toEqual([]);

	command.hooks = () => ({
		async after(_, result) {
			return JSON.stringify(JSON.parse(result.text).slice(-1));
		},
	});
	expect(await targets()).toMatchObject([{ name: 'reviewer-9' }]);
});

test('reading pending peer mail takes it out of the conversation queue', async () => {
	const { session: sender, deliveries: sent } = connected();
	const { session: recipient, chat, deliveries } = connected();
	chat.queue_paused = () => true;
	const id = recipient.id()!;
	expect(await sender.peers!.list()).toContain(id);
	await expect(
		sender.peers!.send('not-an-id', 'ask'),
	).rejects.toThrow('Invalid session_send');
	await sender.peers!.send(id, 'a question');
	const message = await recipient.peers!.inbox();
	expect(message).toContain(sender.id());
	expect(message).toContain('a question');
	expect(await recipient.peers!.inbox()).not.toContain('a question');
	expect(recipient.history()).toHaveLength(0);
	expect(deliveries()).toMatchObject([
		{
			message_id: sent()[0].message_id,
			sender: sender.id(),
			recipient: id,
			outcome: 'inbox',
		},
	]);
	expect(sent()).toMatchObject([{ outcome: 'queued' }]);
	expect(chat.queue.items).toHaveLength(0);
});

test('peer mail steers a running reply once without interrupting it', async () => {
	const { session: sender } = connected();
	const gate = Promise.withResolvers<void>();
	const updates: string[] = [];

	const { chat, session, deliveries } = connected({
		async reply({ steer, signal }) {
			await gate.promise;
			signal.throwIfAborted();
			updates.push(...steer!().map((item) => item.text));
		},
	});

	const reply = chat.send('working');
	await sender.peers!.send(session.id()!, 'say hi');
	expect(chat.phase).toBe('replying');
	gate.resolve();
	await reply;
	expect(updates).toHaveLength(1);
	expect(updates[0]).toContain(sender.id());
	expect(updates[0]).toContain('say hi');
	expect(chat.queue.items).toHaveLength(0);
	expect(await session.peers!.inbox()).not.toContain('say hi');
	expect(deliveries()).toMatchObject([{ outcome: 'steer' }]);
});

test('pending mail stays with its session across /new and /resume', async () => {
	const { session: sender } = connected();
	const { chat, services, open, session, deliveries } = connected();
	services.rename_session('original');
	const id = session.id()!;
	chat.queue_paused = () => true;
	await sender.peers!.send(id, 'for original');
	expect(services.peer_notice?.()).toContain('for original');
	services.new_session();
	expect(chat.queue.items).toHaveLength(0);
	expect(services.peer_notice?.()).toBe('');
	expect(deliveries()).toEqual([]);
	services.resume_session(id);
	expect(deliveries()).toMatchObject([{ outcome: 'queued' }]);
	expect(await open().peers!.inbox()).toContain('for original');
});

test.runIf(workflows.length > 0)(
	'workflow commands allow inspection and advice but enforce trust and reject paid or writing actions at runtime',
	async () => {
		const seen: string[] = [];

		const { open, settings } = command_host({
			async before(call) {
				seen.push(call.name);
			},
		});

		const access = await test_models();
		const { auth_path } = access;

		const { user } = start_extensions(
			{
				auth_path,
				cwd: dirname(auth_path),
				workflow: { access, settings },
			},
			workflows,
		);

		onTestFinished(() => user.found.dispose());
		await user.ready;

		const port = open(user.found.workflows).workflow!;
		expect(await port.advice()).toContain('Project evals');
		expect(seen).toEqual(['workflow_advice']);
		const request = { action: 'inspect' } as const;
		const pending = port.replay(request);
		Object.assign(request, { action: 'run' });
		expect(await pending).toContain('Cases:');
		await expect(port.replay(request)).rejects.toThrow(
			'Only inspect',
		);
		Object.assign(request, { action: 'capture' });
		await expect(port.replay(request)).rejects.toThrow(
			'Only inspect',
		);
		await expect(
			port.replay({ action: 'preview', case_name: 'fixture' }),
		).rejects.toThrow('Select a model');
		await expect(
			port.replay({ action: 'verify', case_name: 'fixture' }),
		).rejects.toThrow('trusted workspace');
	},
);
