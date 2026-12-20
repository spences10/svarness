import type { LiveLaunch } from '@svarness/app/args';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { open_model_access, type ModelAccess } from '@svarness/model';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { temp_folder } from '@svarness/test-support';
import { join } from 'node:path';
import { onTestFinished, vi } from 'vite-plus/test';
import { render_app } from './app.ts';

export function settings_store() {
	const db = open_database(':memory:');
	onTestFinished(() => db.close());

	return open_settings(db);
}

export async function test_models() {
	for (const key of Object.keys(process.env))
		if (/_API_KEY$|_TOKEN$/.test(key)) vi.stubEnv(key, undefined);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});

	const dir = temp_folder('svarness-models-');

	const access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});

	onTestFinished(() => access.close());

	return access;
}

export async function render_settings(
	settings: Settings,
	width: number,
	height: number,
	models?: ModelAccess,
	launch?: LiveLaunch,
) {
	const chat = new Conversation({ model: { async reply() {} } });

	return render_app(chat, {
		width,
		height,
		mode: models ? 'Live' : 'Fixture',
		settings,
		models,
		launch,
	});
}
