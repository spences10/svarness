import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import { Conversation } from '@svarness/core';
import type { ChatModel } from '@svarness/domain';
import type { ExtensionReplay } from '@svarness/domain/harness-api';
import { create_workspace_tools } from '@svarness/local';
import * as live from '@svarness/model';
import {
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { onTestFinished } from 'vite-plus/test';
import App from '../app.svelte';
import {
	extension_ports,
	type ExtensionRuntime,
} from '../extensions/index.ts';
import {
	bind_live_services,
	open_live_model,
} from '../live-model.ts';
import { retry_frame_waits } from './frames.ts';
import { test_models } from './settings.ts';

export function extension_workspace() {
	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-extension-'),
	);

	onTestFinished(() => dir.remove());

	return { cwd: dir.path, auth_path: join(dir.path, 'auth.json') };
}

export function user_extension_workspace() {
	const { cwd: home } = extension_workspace();
	const { cwd } = extension_workspace();

	return {
		home,
		cwd,
		auth_path: join(home, 'svarness', 'auth.json'),
	};
}

export function write_fixture(path: string, text: string) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

export const replay_binding = {
	tool: {
		name: 'trial',
		description: 'Test a case',
		parameters: { type: 'object' },
	},
	advice: 'recommend',
	parse: ({ action, ...input }) =>
		action === 'inspect' ||
		action === 'preview' ||
		action === 'verify'
			? { action, ...input }
			: { problem: 'Unknown test action.' },
} satisfies Parameters<ExtensionReplay['bind']>[0];

export async function live_extension_session(
	model: ChatModel = { async reply() {} },
) {
	const { cwd } = extension_workspace();

	const opened = open_live_model(
		live,
		cwd,
		await create_workspace_tools(cwd),
		new Settings(),
		await test_models(),
		{ approve: false, extensions: [] },
	);

	const slot = opened.extensions.user;
	const { chat, stores, session, close } = open_test_session(model);
	onTestFinished(() => {
		slot.found.dispose();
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
	slot.host = {
		conversation: () => ({ chat, services: session.services }),
	};
	await slot.ready;

	return { slot, chat, stores, services: session.services };
}

export function documented_extension(cwd: string, file: string) {
	const page = readFileSync(
		join(
			import.meta.dirname,
			'../../../../docs/extension-examples.md',
		),
		'utf8',
	);

	const blocks = page.matchAll(
		/^```ts\n\/\/ ([\w-]+\.ts)\n([\s\S]*?)^```$/gm,
	);

	const snippet = blocks.find((match) => match[1] === file);

	if (!snippet) throw new Error(`Missing extension example: ${file}`);
	const path = join(cwd, file);
	writeFileSync(path, snippet[2]);

	return path;
}

export async function render_extension(
	extensions: ExtensionRuntime,
	width: number,
) {
	const conversation = new Conversation({
		model: { async reply() {} },
	});

	onTestFinished(() => conversation.dispose());

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation,
				mode: 'Offline fixture',
				extensions,
			},
		}),
	);

	onTestFinished(() => ui.dispose());

	return {
		keys: ui.mockInput,
		mouse: ui.mockMouse,
		frame: (text: string) => ui.waitForFrame((s) => s.includes(text)),
		gone: (text: string) => ui.waitForFrame((s) => !s.includes(text)),
	};
}
