import { join } from 'node:path';
import type { ExtensionPrivateFile } from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import { talk_file } from './store.ts';
import { Talk } from './talk.ts';

const saved = {
	enabled: true,
	provider: 'deepgram',
	providers: {
		deepgram: { key: 'test-token', model: 'nova', language: 'en' },
		'openai-compatible': {
			key: 'inactive-token',
			endpoint: 'https://speech.example/v1',
		},
	},
	shortcut: 'space',
};

function fixture(text = JSON.stringify(saved)) {
	const file: ExtensionPrivateFile = {
		path: join('config', 'talk.json'),
		read: () => text,
		write: () => {
			throw new Error('Expected a locked update');
		},
		update(change) {
			text = change(text);
		},
	};

	const private_file = vi.fn(() => file);

	const start = () =>
		new Talk({
			file: talk_file('config', { private_file }),
			env: {},
		});

	return { file, private_file, start };
}

test('registration retries and restarts declare every key without rewriting talk.json', () => {
	const { file, private_file, start } = fixture();
	private_file.mockImplementationOnce(() => {
		throw new Error('Declaration interrupted');
	});
	expect(start).toThrow('Declaration interrupted');

	for (let i = 0; i < 2; i++) {
		expect(start().status()).toMatchObject({
			enabled: true,
			provider: { id: 'deepgram' },
			model: 'nova',
			key_source: 'stored',
		});
	}

	expect(private_file).toHaveBeenCalledTimes(3);

	for (const call of private_file.mock.calls)
		expect(call).toEqual([
			file.path,
			{ redact: [['providers', '*', 'key']] },
		]);
	expect(file.read()).toBe(JSON.stringify(saved));
});

test('switching uses the latest keys, then forget removes only keys and disables Talk', () => {
	const { file, start } = fixture();
	const talk = start();
	talk.status();
	start().setup({ provider: 'deepgram', key: 'replacement' });
	expect(talk.setup({ provider: 'openai-compatible' })).toMatchObject(
		{
			endpoint: 'https://speech.example/v1',
			key_source: 'stored',
		},
	);
	talk.enable(false);
	expect(JSON.parse(file.read())).toEqual({
		...saved,
		enabled: false,
		provider: 'openai-compatible',
		providers: {
			...saved.providers,
			deepgram: { ...saved.providers.deepgram, key: 'replacement' },
		},
	});
	expect(talk.forget()).toBe(true);
	expect(JSON.parse(file.read())).toEqual({
		...saved,
		enabled: false,
		provider: 'openai-compatible',
		providers: {
			deepgram: { model: 'nova', language: 'en' },
			'openai-compatible': { endpoint: 'https://speech.example/v1' },
		},
	});
	expect(start().status().key_source).toBeUndefined();
});

test('interrupted replacement leaves the previous sign-in usable until retry', () => {
	const { file, start } = fixture();
	const talk = start();
	vi.spyOn(file, 'update').mockImplementationOnce((change) => {
		change(file.read());
		throw new Error('Interrupted');
	});
	const replace = () =>
		talk.setup({ provider: 'deepgram', key: 'retry' });
	expect(replace).toThrow('Interrupted');
	expect(file.read()).toBe(JSON.stringify(saved));
	expect(talk.status().ready).toBe(true);
	replace();
	expect(JSON.parse(file.read()).providers.deepgram.key).toBe(
		'retry',
	);
});

test('a malformed entry does not hide or erase a sibling sign-in', () => {
	const broken = { key: 'another-token', model: 42 };
	const providers = { ...saved.providers, broken, unknown: null };
	const { file, start } = fixture(
		JSON.stringify({ ...saved, providers }),
	);
	const talk = start();
	expect(talk.status().ready).toBe(true);
	talk.enable(false);
	expect(JSON.parse(file.read()).providers).toEqual(providers);
	talk.forget();
	expect(JSON.parse(file.read()).providers.broken).toEqual({
		model: 42,
	});
});

test('setup cannot replace a malformed provider and discard its key', () => {
	const providers = {
		...saved.providers,
		deepgram: { key: 'stored', model: 42 },
	};
	const text = JSON.stringify({ ...saved, providers });
	const { file, start } = fixture(text);

	expect(() => start().setup({ provider: 'deepgram' })).toThrow();
	expect(file.read()).toBe(text);
});

test.each([
	'{"key":"synthetic"',
	'[]',
	'{"providers":null}',
	'{"providers":[]}',
])('mutations do not overwrite unreadable settings: %s', (text) => {
	const { file, start } = fixture(text);
	const talk = start();
	expect(talk.error).toBe('Invalid talk.json.');
	expect(() => talk.enable(true)).toThrow();
	expect(() => talk.forget()).toThrow();
	expect(() => talk.setup({ provider: 'deepgram' })).toThrow();
	expect(file.read()).toBe(text);
});
