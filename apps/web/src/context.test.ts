import { Conversation, type ContextBreakdown } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import {
	api_route,
	context_route,
	type WebServices,
} from './routes/index.ts';
import { create_state_reader } from './state.svelte.ts';
import { TestSettings } from './test-settings.svelte.ts';

const breakdown: ContextBreakdown = {
	used: 42_000,
	window: 200_000,
	estimated: 39_000,
	parts: [{ label: 'Your messages', tokens: 42_000 }],
};

const services = (
	context_breakdown?: WebServices['context_breakdown'],
): WebServices => ({
	usage: () => {
		throw new Error('unused');
	},
	read_file: async () => '',
	context_breakdown,
});

test('/api/context sends the breakdown, or null when there is none yet', async () => {
	const url = new URL('http://localhost/api/context');

	expect(context_route(services(() => breakdown))).toEqual({
		status: 200,
		type: 'application/json',
		body: JSON.stringify(breakdown),
	});

	expect((await api_route(services(), url)).body).toBe('null');

	expect(
		(
			await api_route(
				services(() => undefined),
				url,
			)
		).body,
	).toBe('null');
});

test('the page gets the meter with each state, and none before a request', () => {
	const chat = new Conversation({ model: { async reply() {} } });
	const reader = create_state_reader(chat, new TestSettings(), []);

	expect(reader.read_state().scalars.meter).toBeNull();

	chat.messages.push(
		{ role: 'user', text: 'hi' },
		{
			role: 'assistant',
			text: 'hello',
			telemetry: {
				requests: [
					{
						started_at: 0,
						ended_at: 1,
						input_tokens: 1000,
						output_tokens: 5,
						cache_read_tokens: 8000,
						cache_write_tokens: 0,
						cost_usd: 0,
						context_window: 10_000,
					},
				],
				tools: [],
			},
		},
	);

	expect(reader.read_state().scalars.meter).toEqual({
		used: 9000,
		window: 10_000,
		percent: 90,
		warn: true,
	});
	chat.dispose();
});

test('the page gets the session name with each state, empty before there is one', () => {
	const chat = new Conversation({ model: { async reply() {} } });
	let name = '';
	let mail = '';

	const reader = create_state_reader(chat, new TestSettings(), [], {
		session_name: () => name,
		peer_notice: () => mail,
	});

	expect(reader.read_state().scalars.session_name).toBe('');
	mail = 'Peer message from another session';
	expect(reader.read_state().scalars.peer_notice).toBe(mail);
	expect(reader.read_state().messages).toEqual([]);
	name = 'modular-app-features';
	expect(reader.read_state().scalars.session_name).toBe(
		'modular-app-features',
	);
	chat.dispose();
});

test('the page gets the header model name with each state, empty when the terminal gives none', () => {
	const chat = new Conversation({ model: { async reply() {} } });
	let model = 'DeepSeek V4.1 Flash';
	const settings = new TestSettings();

	const reader = create_state_reader(chat, settings, [], {
		model_name: () => model,
	});

	expect(reader.read_state().scalars.model).toBe(
		'DeepSeek V4.1 Flash',
	);
	model = 'Other model';
	expect(reader.read_state().scalars.model).toBe('Other model');

	expect(
		create_state_reader(chat, settings, []).read_state().scalars
			.model,
	).toBe('');
	chat.dispose();
});

test('the page gets the splash facts, still or not, and nothing while the setting is off', () => {
	const chat = new Conversation({ model: { async reply() {} } });
	const settings = new TestSettings();

	const reader = create_state_reader(chat, settings, [], {
		version: () => '1.2.3',
	});

	const { splash } = reader.read_state().scalars;

	expect(splash?.animate).toBe(true);
	expect(splash?.facts[0]).toEqual({
		label: 'version',
		value: 'svarness 1.2.3',
	});
	expect(splash?.facts.at(-1)?.value).toBe('svarness');
	settings.splash = 'still';
	expect(reader.read_state().scalars.splash?.animate).toBe(false);
	settings.splash = 'off';
	expect(reader.read_state().scalars.splash).toBeNull();
	chat.dispose();
});
