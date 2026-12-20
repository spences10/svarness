import {
	fields,
	Settings,
} from '@svarness/app/settings/settings.svelte';
import type { ModelAccess } from '@svarness/model';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import {
	render_settings,
	settings_store,
	test_models,
} from './test/settings.ts';

async function mount(models: ModelAccess, launch_width?: number) {
	const store = settings_store();
	const settings = new Settings(store, '/w', models);

	const ui = await render_settings(
		settings,
		launch_width ?? 100,
		30,
		models,
		launch_width
			? { kind: 'live', cwd: '/w', extensions: [] }
			: undefined,
	);

	const keys = ui.mockInput;

	async function frame(text: string) {
		const shown = await ui.waitForFrame((s) => s.includes(text));
		expect(shown).not.toMatch(/secret-value|test-secret/);

		return shown;
	}

	async function command(text: string, expected: string) {
		await keys.typeText(text);
		keys.pressEnter();

		return frame(expected);
	}

	async function login(prompt: string) {
		const title = 'Log in · choose a provider';

		if (launch_width) await frame(title);
		else await command('/login', title);
		await keys.typeText('OpenAI');
		await frame('› OpenAI ·');
		keys.pressEnter();
		await frame('Paste a key');
		keys.pressArrow('down');
		keys.pressEnter();

		return frame(prompt);
	}

	return { ui, keys, frame, command, login, store };
}

test.each([48, 120])(
	'first launch goes from login to the model picker at %i columns',
	async (width) => {
		const access = await test_models();
		const { keys, login, frame } = await mount(access, width);
		await login('OpenAI API key');
		await keys.pasteBracketedText('sk-test-secret');
		keys.pressEnter();
		await frame(`› ${access.models('openai')[0].name}`);
		keys.pressEnter();
		await frame('Model · openai/');
	},
);

test('Esc skips launch setup without reopening it', async () => {
	const { ui, keys, frame, command } = await mount(
		await test_models(),
		100,
	);

	await frame('Log in · choose a provider');
	keys.pressEscape();
	await ui.waitForFrame(
		(s) => !s.includes('Log in · choose a provider'),
	);
	await command('/model', 'No provider is set up');
});

test('/login preserves instruction lines and redacts a provider error', async () => {
	const { login, keys, frame } = await mount({
		...(await test_models()),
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

test('/login stores an API key without drawing it; /model and /logout use it', async () => {
	const access = await test_models();
	const { keys, frame, command, login, store } = await mount(access);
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
	expect(new Settings(store).model).toBe('');
	await command('/model default', 'Default for new sessions');
	expect(new Settings(store).session_model.value).toMatchObject({
		provider: 'openai',
		model: id,
	});

	await command('/logout', 'Log out of');
	keys.pressEnter();
	await frame('Removed the stored OpenAI credentials');
	expect(await access.stored()).toEqual([]);
});

test('/model without any provider explains how to add one', async () => {
	const { command } = await mount(await test_models());
	await command('/model', 'No provider is set up');
});

test('thinking levels follow the chosen model, and changing provider clears the model', async () => {
	const access = await test_models();
	const store = settings_store();
	const settings = new Settings(store, '/w', access);
	const thinking = fields.find((f) => f.key === 'thinking')!;
	expect(settings.choices(thinking)).toEqual([]);

	const reasoning = access
		.models('openai')
		.find((m) => m.thinking.length)!;

	settings.set('provider', 'openai');
	settings.set('model', reasoning.id);
	expect(settings.choices(thinking).map((o) => o.value)).toEqual(
		reasoning.thinking,
	);
	settings.set('thinking', 'high');
	expect(settings.thinking).toBe('high');
	expect(new Settings(store, '/w', access).thinking).toBe('off');
	settings.set('provider', 'anthropic');
	expect(settings.model).toBe('');
	expect(store.getSetting('model')).toBeUndefined();
	expect(settings.describe('provider')).toBe('Anthropic');
});
