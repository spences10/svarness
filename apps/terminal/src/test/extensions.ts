import type { AppServices } from '@svarness/app/services';
import { Conversation } from '@svarness/core';
import {
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { onTestFinished } from 'vite-plus/test';
import App from '../app.svelte';
import type { ExtensionRuntime } from '../extensions/index.ts';
import { retry_frame_waits } from './frames.ts';

export function extension_workspace() {
	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-extension-'),
	);

	onTestFinished(() => dir.remove());

	return { cwd: dir.path, auth_path: join(dir.path, 'auth.json') };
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
	kitty = true,
	live?: { chat: Conversation; services: AppServices },
) {
	const conversation =
		live?.chat ??
		new Conversation({
			model: { async reply() {} },
		});

	if (!live) onTestFinished(() => conversation.dispose());

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height: 24,
			kittyKeyboard: kitty,
			props: {
				conversation,
				mode: 'Offline fixture',
				extensions,
				services: live?.services,
			},
		}),
	);

	let cleanup: Promise<void> | undefined;
	const dispose = () => (cleanup ??= ui.dispose());
	onTestFinished(dispose);

	return {
		keys: ui.mockInput,
		frame: (text: string) => ui.waitForFrame((s) => s.includes(text)),
		gone: (text: string) => ui.waitForFrame((s) => !s.includes(text)),
		dispose,
	};
}
