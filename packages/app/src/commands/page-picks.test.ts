import { Conversation } from '@svarness/core';
import { themes } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import type { AppServices, ModelServices } from '../services.ts';
import { Settings } from '../settings/settings.svelte.ts';
import {
	apply_page_pick,
	run_page_command,
} from './page-commands.ts';

const idle = () => new Conversation({ model: { async reply() {} } });

function models(stored: string[] = ['openai']) {
	const removed: string[] = [];

	const used: Partial<ModelServices> = {
		auth_path: '/auth.json',
		configured: async () => [
			{ provider: 'openai', source: 'stored', type: 'api_key' },
		],
		models: (p: string) =>
			p === 'openai'
				? [
						{
							provider: 'openai',
							id: 'gpt-x',
							name: 'GPT X',
							thinking: ['high'],
						},
					]
				: [],
		provider_name: (p: string) => (p === 'openai' ? 'OpenAI' : p),
		stored: async () => stored,
		logout: async (id: string) => void removed.push(id),
	};

	// SAFETY: the commands read only these parts of ModelServices.
	const fake = used as ModelServices;

	return { fake, removed };
}

test('/model returns the ready models as a pick with the picker details', async () => {
	const outcome = await run_page_command('/model', {
		chat: idle(),
		settings: new Settings(),
		models: models().fake,
	});

	expect(outcome).toMatchObject({
		kind: 'pick',
		pick: 'model',
		title: 'Model',
		options: [
			{
				id: 'openai/gpt-x',
				label: 'GPT X',
				group: 'OpenAI',
				marker: '◆',
			},
		],
	});
});

test('choosing a model sets provider and model as the terminal does, and refuses a row that is not offered', async () => {
	const settings = new Settings();
	const deps = { chat: idle(), settings, models: models().fake };

	const outcome = await apply_page_pick(
		'model',
		'openai/gpt-x',
		deps,
	);

	expect(outcome.kind).toBe('message');
	expect(
		await run_page_command('/model default', deps),
	).toMatchObject({ kind: 'message' });
	expect([settings.provider, settings.model]).toEqual([
		'openai',
		'gpt-x',
	]);

	await expect(
		apply_page_pick('model', 'openai/nope', deps),
	).rejects.toThrow('not a model that is ready');
});

test('/logout lists stored credentials and choosing one removes it', async () => {
	const { fake, removed } = models();

	const deps = {
		chat: idle(),
		settings: new Settings(),
		models: fake,
	};

	const listed = await run_page_command('/logout', deps);

	expect(listed).toMatchObject({
		kind: 'pick',
		pick: 'logout',
		title: 'Log out of',
		options: [{ id: 'openai', label: 'OpenAI' }],
	});

	const done = await apply_page_pick('logout', 'openai', deps);
	expect(done.kind).toBe('message');
	expect(removed).toEqual(['openai']);

	await expect(
		apply_page_pick('logout', 'other', deps),
	).rejects.toThrow('No stored credentials');
});

test('while a reply runs the list still opens, and logging out waits for the reply', async () => {
	let release!: () => void;

	const chat = new Conversation({
		model: { reply: () => new Promise<void>((d) => (release = d)) },
	});

	const turn = chat.send('go');
	const { fake, removed } = models();
	const deps = { chat, settings: new Settings(), models: fake };

	expect((await run_page_command('/logout', deps)).kind).toBe('pick');

	expect(await apply_page_pick('logout', 'openai', deps)).toEqual({
		kind: 'queued',
	});

	expect(removed).toEqual([]);
	expect(chat.queue.items.map((i) => i.text)).toEqual([
		'/logout openai',
	]);
	release();
	await turn;
});

test('/history and /resume list the sessions as a pick', async () => {
	const used: Partial<AppServices> = {
		list_sessions: () => [
			{
				id: 's1',
				title: 'Earlier',
				updated: 1,
				parent_id: null,
				parent_turn: null,
			},
		],
		current_session: () => 's2',
	};

	// SAFETY: the list reads only list_sessions and current_session.
	const services = used as AppServices;

	for (const text of ['/history', '/resume'])
		expect(
			await run_page_command(text, {
				chat: idle(),
				settings: new Settings(),
				services,
			}),
		).toMatchObject({
			kind: 'pick',
			pick: 'history',
			title: 'Workspace history',
			options: [{ id: 's1', label: 'Earlier' }],
		});
});

test('/theme lists personal and built-in themes and applies the chosen palette', async () => {
	const personal = { ...themes[0], name: 'Studio' };
	const palettes = [...themes, personal];

	const settings = new Settings();
	settings.add_themes([personal]);

	const deps = { chat: idle(), settings };
	const listed = await run_page_command('/theme', deps);

	if (listed.kind !== 'pick') throw new Error('Not a pick.');
	expect(listed.options.map((o) => o.id)).toEqual(
		palettes.map((t) => t.name),
	);

	await apply_page_pick('theme', personal.name, deps);
	expect(settings.active_theme).toBe(personal);

	await expect(
		apply_page_pick('theme', 'nope', deps),
	).rejects.toThrow('No theme');
});

test('/help in the page points at the / picker; an unknown pick is refused', async () => {
	const deps = { chat: idle(), settings: new Settings() };
	expect((await run_page_command('/help', deps)).kind).toBe(
		'message',
	);

	await expect(apply_page_pick('nope', 'x', deps)).rejects.toThrow(
		'Unknown list',
	);
});
