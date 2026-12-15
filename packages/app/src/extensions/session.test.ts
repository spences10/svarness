import { Conversation } from '@svarness/core';
import { run_call } from '@svarness/model';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { Settings } from '../settings/settings.svelte.ts';
import { open_test_session } from '../test/session.ts';
import { extension_session } from './session.ts';

test('a command reads detached, masked transcript text and the effective selection without extra tools', () => {
	const chat = new Conversation({
		model: { async reply() {} },
		redact: (text) => text.replace('secret', '[masked]'),
	});

	onTestFinished(() => chat.dispose());
	chat.restore([
		{
			role: 'user',
			text: 'secret',
			images: [
				{ name: 'private', mime: 'image/png', data: 'aaa', bytes: 3 },
			],
		},
		{
			role: 'assistant',
			text: 'done',
			thinking: { text: 'private', started_at: 0 },
		},
	]);
	const override = { provider: 'local', model: 'fake' };

	const settings = new Settings(
		undefined,
		undefined,
		undefined,
		override,
	);

	settings.session_model.select({
		provider: 'saved',
		model: 'other',
		thinking: 'low',
	});

	const session = extension_session(
		{ chat, run_call, settings, session: () => 'initial' },
		new AbortController().signal,
	);

	expect(session.id()).toBe('initial');
	expect(session.model()).toEqual({ ...override, thinking: 'low' });
	const messages = session.history();
	expect(messages).toEqual([
		{ role: 'user', text: '[masked]' },
		{ role: 'assistant', text: 'done' },
	]);
	expect(() =>
		Object.assign(messages[0], { text: 'replace' }),
	).toThrow();
	expect(chat.messages[0].text).toBe('secret');
	expect(session.agents).toBeUndefined();
	expect(session.peers).toBeUndefined();
	expect(session.workflow).toBeUndefined();
});

test('switching away and back cannot revive an earlier command; disposal ends the latest one', async () => {
	const {
		chat,
		session: { services },
		close,
	} = open_test_session();

	const settings = new Settings();

	const open = () =>
		extension_session(
			{
				chat,
				settings,
				run_call,
				session: () => services.current_session(),
			},
			services.session_signal!(),
		);

	const first = open();
	const id = first.id()!;
	await chat.send('hello');
	services.new_session();
	expect(() => first.history()).toThrow();
	services.resume_session(id);
	expect(() => first.model()).toThrow();
	const resumed = open();
	expect(resumed.id()).toBe(id);
	close();
	expect(() => resumed.history()).toThrow();
});
