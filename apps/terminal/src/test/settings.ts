import type { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { open_model_access, type ModelAccess } from '@svarness/model';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { onTestFinished, vi } from 'vite-plus/test';
import App from '../app.svelte';
import { retry_frame_waits } from './frames.ts';

export function settings_store() {
	const db = open_database(':memory:');
	onTestFinished(() => db.close());

	return open_settings(db);
}

// Give each picker or login test its own empty credential store.
export async function test_models() {
	for (const key of Object.keys(process.env))
		if (/_API_KEY$|_TOKEN$/.test(key)) vi.stubEnv(key, undefined);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});

	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-models-'),
	);

	onTestFinished(() => dir.remove());

	const access = await open_model_access({
		auth_path: join(dir.path, 'svarness', 'auth.json'),
	});

	onTestFinished(() => access.close());

	return access;
}

export async function render_settings(
	settings: Settings,
	width: number,
	height: number,
	models?: ModelAccess,
) {
	const chat = new Conversation({ model: { async reply() {} } });

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: models ? 'Live' : 'Fixture',
				settings,
				models,
			},
		}),
	);

	onTestFinished(async () => {
		await ui.dispose();
		chat.dispose();
	});

	return ui;
}
