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
import {
	afterAll,
	beforeAll,
	expect,
	onTestFinished,
	test,
} from 'vite-plus/test';
import App from './app.svelte';
import { frame_with } from './test/frames.ts';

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

async function mount(models = access) {
	const chat = new Conversation({ model: { async reply() {} } });
	const store = memory();

	const ui = await testRender(App, {
		width: 100,
		height: 30,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Live',
			settings: new Settings(store, '/w', access),
			models,
		},
	});

	onTestFinished(async () => {
		await ui.dispose();
		chat.dispose();
	});

	const keys = ui.mockInput;

	async function frame(text: string) {
		const shown = await frame_with(ui, text);
		expect(shown).not.toMatch(/secret-value|test-secret/);

		return shown;
	}

	async function command(text: string, expected: string) {
		await keys.typeText(text);
		keys.pressEnter();

		return frame(expected);
	}

	async function login(prompt: string) {
		await command('/login', 'Log in · choose a provider');
		await keys.typeText('OpenAI');
		await frame('› OpenAI ·');
		keys.pressEnter();

		return frame(prompt);
	}

	return { keys, frame, command, login, store };
}

test('/login preserves instruction lines and redacts a provider error', async () => {
	const { login, keys, frame } = await mount({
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
	});

	expect(await login('Enter key:')).toMatch(
		/Follow these steps:.*\n.*https:\/\/example\.test\/login/,
	);
	await keys.pasteBracketedText('test-secret');
	keys.pressEnter();

	expect(await frame('Rejected')).toContain('••••');
});

test('/login stores an API key without ever drawing it; /model and /logout use it', async () => {
	const { keys, frame, command, login, store } = await mount();
	await login('OpenAI API key');
	await keys.typeText('sk-test-X');
	keys.pressBackspace();
	await keys.pasteBracketedText(' secret-value-\n1234 ');
	await frame('••••');
	keys.pressEnter();
	await frame('Saved the API key for OpenAI');
	expect(
		JSON.parse(readFileSync(access.auth_path, 'utf8')).openai.key,
	).toBe('sk-test-secret-value-1234');

	await command('/model', 'Model');
	const { id, name } = access.models('openai')[0];
	await keys.typeText(`openai/${id}`);
	await frame(`› ${name}`);
	keys.pressEnter();
	await frame(`Model · openai/${id}`);
	expect(store.data.has('model')).toBe(false);
	await command('/model default', 'Default for new sessions');
	expect(store.data.get('provider')).toBe('openai');
	expect(store.data.get('model')).toBe(id);

	await command('/logout', 'Log out of');
	keys.pressEnter();
	await frame('Removed the stored OpenAI credentials');
	expect(await access.stored()).toEqual([]);
});

test('/model without any provider explains how to add one', async () => {
	const { command } = await mount();
	await command('/model', 'No provider is set up');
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
