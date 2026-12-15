import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { ChatModel } from '@svarness/domain';
import type { ExtensionContext } from '@svarness/domain/extension-api';
import * as live from '@svarness/model';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import {
	bind_live_services,
	open_live_model,
} from '../live-model.ts';
import { test_models } from '../test/settings.ts';
import { extension_ports, user_slot } from './index.ts';

// Exercise the live host, including its session switch and command dispatcher,
// without a microphone, network request or real credentials.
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

	const slot = user_slot(opened.extensions)!;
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
	expect(ctx.session?.agents?.list()).toEqual([]);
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
