import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { ChatModel } from '@svarness/domain';
import type {
	ExtensionContext,
	ExtensionSessionStart,
	ExtensionSessionEnd,
} from '@svarness/domain/harness-api';
import * as live from '@svarness/model';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import {
	bind_live_services,
	open_live_model,
} from '../live-model.ts';
import { replay_binding } from '../test/extensions.ts';
import { test_models } from '../test/settings.ts';
import { extension_ports } from './index.ts';

async function command_fixture() {
	const access = await test_models();
	const cwd = dirname(access.auth_path);
	const settings = new Settings();

	const unavailable = async (): Promise<never> => {
		throw new Error('Unexpected tool call');
	};

	const opened = open_live_model(
		live,
		cwd,
		{ read: unavailable, list: unavailable, codemode: unavailable },
		settings,
		access,
	);

	const sent: string[] = [];

	const model: ChatModel = {
		prepare_audio: (bytes, target) => ({
			provider: target.provider!,
			base64: () => Buffer.from(bytes).toString('base64'),
		}),
		async reply({ audio, on_event }) {
			if (audio) sent.push(audio.base64());
			on_event({ type: 'text', delta: 'Received' });
		},
	};

	const { chat, session, stores, close } = open_test_session(
		model,
		() => false,
	);

	const slot = opened.extensions.user;
	onTestFinished(() => {
		slot.found.dispose();
		opened.team?.team?.dispose();
		close();
	});
	opened.bind(
		chat,
		{ model, ...extension_ports(opened.extensions) },
		{
			stores,
			workspace: cwd,
			session: () => session.services.current_session(),
		},
	);
	bind_live_services(session, opened);
	let focused = true;
	slot.host = { main: () => focused };
	let received: ExtensionContext;
	await slot.found.register(
		(api) => {
			api.register_command({
				name: 'listen',
				description: 'Test recording',
				run(_, ctx) {
					received = ctx;
				},
			});
			api.on('tool_call', (_, ctx) => {
				received = ctx;
			});
		},
		join(cwd, 'listener.ts'),
	);

	const command = async () => {
		await slot.run('listen', '');

		return received;
	};

	return {
		access,
		slot,
		settings,
		chat,
		services: session.services,
		command,
		sent,
		blur: () => {
			focused = false;
		},
		latest: () => received,
	};
}

const astra = { provider: 'openai-codex', model: 'gpt-6.3-astra' };
const sample = Uint8Array.of(1, 2, 3);

test('a live slash command gets the active session and audio, but model hooks get neither', async () => {
	const { slot, settings, command, sent, latest } =
		await command_fixture();

	expect((await command()).audio).toBeUndefined();
	settings.session_model.select(astra);
	const ctx = await command();

	expect(ctx.session?.agents).toBeUndefined();
	expect(ctx.session?.model()).toMatchObject(astra);
	await ctx.audio!.send(sample, 'Listen');
	expect(sent).toEqual(['AQID']);
	expect(ctx.session?.history()).toMatchObject([
		{ role: 'user', text: expect.stringContaining('Listen') },
		{ role: 'assistant', text: 'Received' },
	]);
	await expect(ctx.audio!.send(sample)).rejects.toThrow(
		/conversation changed/,
	);
	await slot.hooks.before!(
		{ name: 'read', input: {} },
		new AbortController().signal,
	);
	expect(latest().audio).toBeUndefined();
	expect(latest().session).toBeUndefined();
	expect(latest().composer).toBeUndefined();
});

test('model discovery reads current providers without leaking credentials or requesting a reply', async () => {
	const { access, command, slot } = await command_fixture();
	await slot.found.register((api) =>
		api.register_tool(api.replay!.bind(replay_binding)),
	);
	const session = (await command()).session!;

	const stream = vi.fn((): never => {
		throw new Error('Unexpected model request');
	});

	access.stream = stream;
	await expect(session.models()).resolves.toEqual([]);
	writeFileSync(
		access.auth_path,
		JSON.stringify({
			openai: {
				type: 'oauth',
				access: 'private-token',
				refresh: 'private-refresh',
				expires: 1,
				accountId: 'private-account',
			},
		}),
	);
	const models = await session.models();
	expect(models.length).toBeGreaterThan(0);
	expect(models).toStrictEqual(access.models('openai'));

	writeFileSync(access.auth_path, '{');
	await expect(session.models()).rejects.toThrow(
		/^Cannot list configured models\.$/,
	);
	await expect(
		session.workflow!.replay({
			action: 'inspect',
			model_query: 'openai',
		}),
	).rejects.toThrow(/^Cannot list configured models\.$/);
	expect(stream).not.toHaveBeenCalled();
});

test('commands see only configured model details and workflow search preserves catalogue order', async () => {
	const { access, command, slot } = await command_fixture();
	access.configured = async () => [
		{ provider: 'z', source: 'stored', type: 'oauth' },
		{ provider: 'a', source: 'API_KEY', type: 'api_key' },
	];

	const reasoning: live.ModelInfo = {
		provider: 'z',
		id: 'chat-2',
		name: 'Quick',
		context_window: 8192,
		thinking: ['low', 'high'],
	};

	const plain = {
		provider: 'a',
		id: 'chat-3',
		name: 'Quick',
		thinking: [],
	};

	const other = { ...plain, provider: 'z', name: 'Slow' };

	const internal = {
		...reasoning,
		thinking: [...reasoning.thinking],
		token: 'private',
	};

	access.models = (provider) =>
		provider === 'z' ? [internal, other] : [plain];

	await slot.found.register((api) =>
		api.register_tool(api.replay!.bind(replay_binding)),
	);

	const session = (await command()).session!;
	const models = await session.models();
	expect(models).toStrictEqual([reasoning, other, plain]);
	expect(Object.isFrozen(models)).toBe(true);
	expect(Object.isFrozen(models[0])).toBe(true);
	expect(Object.isFrozen(models[0].thinking)).toBe(true);

	await expect(
		session.workflow!.replay({
			action: 'inspect',
			model_query: 'QUICK  /chat',
		}),
	).resolves.toContain(
		'2 matching configured models. Narrow model_query for more.\nQuick: z/chat-2\nQuick: a/chat-3',
	);

	internal.name = 'Renamed';
	internal.thinking.pop();
	expect(models[0]).toStrictEqual(reasoning);
	expect((await session.models())[0]).toMatchObject({
		name: 'Renamed',
		thinking: ['low'],
	});
});

test('session events follow live identities without Agents and stop on unload', async () => {
	const { slot, services, chat } = await command_fixture();
	const { found } = slot;
	const events: (ExtensionSessionStart | ExtensionSessionEnd)[] = [];
	const order: string[] = [];
	await found.register((api) => {
		api.on('session_start', (event) => {
			events.push(event);
			order.push(event.reason);
		});
		api.on('session_end', (event) => {
			events.push(event);
			order.push(event.signal.aborted ? event.reason : 'not aborted');
		});
		api.on('dispose', () => order.push('cleanup'));
	});

	const ready = () =>
		found.ready((source) => slot.context(found.signal, source));

	const first = services.current_session();
	expect(found.team).toBeUndefined();
	expect(events).toEqual([]);
	ready();
	ready();
	expect(events[0]).toEqual({
		id: first,
		workspace: services.workspace,
		reason: 'new',
		signal: expect.any(AbortSignal),
	});
	expect(events[0].signal.aborted).toBe(false);
	await chat.send('Save this session');
	services.new_session();
	const second = services.current_session();
	expect(events[0].signal.aborted).toBe(true);
	expect(events[1].signal).toBe(events[0].signal);
	expect(events[2].signal.aborted).toBe(false);
	expect(() => services.resume_session('missing')).toThrow();
	services.resume_session(first);
	expect(events[4].signal).not.toBe(events[0].signal);
	services.branch_session(null);
	const branch = services.current_session();
	found.dispose();
	services.new_session();
	expect(order).toEqual([
		'new',
		'switch',
		'new',
		'switch',
		'resume',
		'switch',
		'branch',
		'dispose',
		'cleanup',
	]);
	expect(events.map(({ id }) => id)).toEqual([
		first,
		first,
		second,
		second,
		first,
		first,
		branch,
		branch,
	]);
});

test('changing chat or leaving the composer invalidates a pending recording', async () => {
	const { settings, slot, services, command, blur, sent } =
		await command_fixture();

	settings.session_model.select(astra);
	const first = await command();
	first.set_status('Recording');
	services.new_session();
	expect(first.signal.aborted).toBe(true);
	expect(slot.status.size).toBe(0);
	await expect(first.audio!.send(sample)).rejects.toThrow();
	expect(() => first.session!.history()).toThrow();
	const next = await command();
	blur();
	await expect(next.audio!.send(sample)).rejects.toThrow(
		/conversation changed/,
	);
	expect((await command()).audio).toBeUndefined();
	expect(sent).toEqual([]);
});
