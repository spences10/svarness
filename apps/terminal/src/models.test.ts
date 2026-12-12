import {
	fields,
	Settings,
} from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { open_model_access, type ModelAccess } from '@svarness/model';
import type { SettingsStore } from '@svarness/settings';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

// No real provider keys from the shell; nothing here reaches a network.
for (const key of Object.keys(process.env))
	if (/_API_KEY$|_TOKEN$/.test(key)) delete process.env[key];

let dir: string;
let access: ModelAccess;

beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-models-'));
	access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});
});

afterAll(() => rmSync(dir, { recursive: true }));

function memory(): SettingsStore & { data: Map<string, string> } {
	const data = new Map<string, string>();

	return {
		data,
		getSetting: (key) => data.get(key),
		setSetting(key, value) {
			if (value === undefined) data.delete(key);
			else data.set(key, value);
		},
	};
}

async function mount(settings: Settings, models = access) {
	const chat = new Conversation({ model: { async reply() {} } });

	const ui = await testRender(App, {
		width: 100,
		height: 30,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Live',
			settings,
			models,
		},
	});

	retry_frame_waits(ui);

	return { ui, chat, keys: ui.mockInput };
}

test('/login preserves instruction lines and redacts a provider error', async () => {
	const { ui, keys } = await mount(
		new Settings(memory(), '/w', access),
		{
			...access,
			async login(_provider, _type, interaction) {
				interaction.notify({
					type: 'info',
					message: 'Follow these steps:',
					links: [{ url: 'https://example.test/login' }],
				});

				const key = await interaction.prompt({
					type: 'secret',
					message: 'Enter key:',
				});

				throw new Error(`Rejected ${key}`);
			},
		},
	);

	try {
		await keys.typeText('/login');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('Log in · choose a provider'),
		);
		await keys.typeText('OpenAI');
		await ui.waitForFrame((s) => s.includes('› OpenAI ·'));
		keys.pressEnter();

		const frame = await ui.waitForFrame((s) =>
			s.includes('Enter key:'),
		);

		expect(frame).toMatch(
			/Follow these steps:.*\n.*https:\/\/example\.test\/login/,
		);
		await keys.pasteBracketedText('test-secret');
		keys.pressEnter();

		const failure = await ui.waitForFrame((s) =>
			s.includes('Rejected'),
		);

		expect(failure).not.toContain('test-secret');
		expect(failure).toContain('••••');
	} finally {
		ui.renderer.destroy();
	}
});

test('/login stores an API key without ever drawing it; /model and /logout use it', async () => {
	const store = memory();
	const settings = new Settings(store, '/w', access);
	const { ui, chat, keys } = await mount(settings);
	const secret = 'sk-test-secret-value-1234';
	const frames: string[] = [];

	const frame = async (check: (s: string) => boolean) => {
		const s = await ui.waitForFrame(check);
		frames.push(s);

		return s;
	};

	try {
		await keys.typeText('/login');
		keys.pressEnter();
		await frame((s) => s.includes('Log in · choose a provider'));
		await keys.typeText('OpenAI');
		await frame((s) => s.includes('› OpenAI ·'));
		keys.pressEnter();
		await frame((s) => s.includes('OpenAI API key'));
		await keys.typeText('sk-test-X');
		keys.pressBackspace();
		await keys.pasteBracketedText(' secret-value-\n1234 ');
		await frame((s) => s.includes('••••'));
		keys.pressEnter();
		await frame((s) => s.includes('Saved the API key for OpenAI'));

		for (const s of frames) expect(s).not.toContain('secret-value');
		expect(
			JSON.parse(readFileSync(access.auth_path, 'utf8')).openai.key,
		).toBe(secret);

		await keys.typeText('/model');
		keys.pressEnter();
		await frame((s) => s.includes('Model'));
		const id = access.models('openai')[0].id;
		await keys.typeText(`openai/${id}`);
		await frame((s) =>
			s.includes(`› ${access.models('openai')[0].name}`),
		);
		keys.pressEnter();
		await frame((s) => s.includes(`Model · openai/${id}`));
		expect(store.data.has('model')).toBe(false);
		await keys.typeText('/model default');
		keys.pressEnter();
		await frame((s) => s.includes('Default for new sessions'));
		expect(store.data.get('provider')).toBe('openai');
		expect(store.data.get('model')).toBe(id);

		await keys.typeText('/logout');
		keys.pressEnter();
		await frame((s) => s.includes('Log out of'));
		keys.pressEnter();
		await frame((s) =>
			s.includes('Removed the stored OpenAI credentials'),
		);
		expect(await access.stored()).toEqual([]);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('/model without any provider explains how to add one', async () => {
	const { ui, chat, keys } = await mount(
		new Settings(memory(), '/w', access),
	);

	try {
		await keys.typeText('/model');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('No provider is set up'));
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('thinking levels follow the chosen model, and changing provider clears the model', () => {
	const store = memory();
	const settings = new Settings(store, '/w', access);
	const thinking = fields.find((f) => f.key === 'thinking')!;
	expect(settings.choices(thinking)).toEqual([]);

	const reasoning = access
		.models('openai')
		.find((m) => m.thinking.length)!;

	settings.set('provider', 'openai');
	settings.set('model', reasoning.id);
	expect(settings.choices(thinking).map((o) => o.value)).toEqual([
		...reasoning.thinking,
	]);
	settings.set('thinking', 'high');
	expect(settings.thinking).toBe('high');
	expect(new Settings(store, '/w', access).thinking).toBe('off');
	settings.set('provider', 'anthropic');
	expect(settings.model).toBe('');
	expect(store.data.has('model')).toBe(false);
	expect(settings.describe('provider')).toBe('Anthropic');
});
