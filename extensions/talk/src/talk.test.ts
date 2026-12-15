import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import type { SpeechProvider, Transcript } from './provider.ts';
import type { Recorder } from './recorder.ts';
import { Talk } from './talk.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-talk-'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

// A provider that echoes how many bytes it heard, as one final result.
const echo: SpeechProvider = {
	id: 'echo',
	name: 'Echo',
	streams: false,
	key: 'required',
	defaults: { endpoint: 'https://echo.example/v1', model: 'e1' },
	env_keys: () => ['ECHO_KEY'],
	open(config, on) {
		let bytes = 0;

		return {
			send: (pcm) => void (bytes += pcm.byteLength),
			async finish() {
				on.transcript({
					text: `${bytes} bytes via ${config.model} with ${config.key}`,
					final: true,
				});
			},
			cancel() {},
		};
	},
};

const local: SpeechProvider = {
	...echo,
	id: 'local',
	name: 'Local',
	key: 'optional',
	defaults: { endpoint: 'http://127.0.0.1:8080/v1', model: 'l1' },
	env_keys: () => [],
};

function talk(env: Record<string, string> = {}, recorder?: Recorder) {
	return new Talk({
		config_dir: join(dir, 'svarness'),
		env,
		providers: [echo, local],
		recorder,
	});
}

test('off and not ready until set up', () => {
	const t = talk();
	const status = t.status();

	expect(status).toMatchObject({
		enabled: false,
		ready: false,
		provider: { id: 'echo' },
		destination: 'echo.example',
		local: false,
	});
	expect(status.key_source).toBeUndefined();
});

test('setup stores the key in a private file and reports only its source', () => {
	const t = talk();
	const status = t.setup({ provider: 'echo', key: 'secret-key' });

	expect(status).toMatchObject({ enabled: true, ready: true });
	expect(status.key_source).toBe('stored');
	expect(JSON.stringify(status)).not.toContain('secret-key');
	expect(t.path).toBe(join(dir, 'svarness', 'talk.json'));
	expect(statSync(t.path).mode & 0o777).toBe(0o600);
	expect(readFileSync(t.path, 'utf8')).toContain('secret-key');
});

test('an environment key is used and named', () => {
	const t = talk({ ECHO_KEY: 'from-env' });

	t.enable(true);
	expect(t.status()).toMatchObject({
		ready: true,
		key_source: 'ECHO_KEY',
	});
});

test('a local endpoint needs no key', () => {
	const t = talk();
	const status = t.setup({ provider: 'local' });

	expect(status).toMatchObject({
		ready: true,
		local: true,
		destination: '127.0.0.1:8080',
	});
});

test('setup keeps choices it was not given, and empty clears', () => {
	const t = talk();

	t.setup({ provider: 'echo', model: 'e2', key: 'k1' });
	expect(t.setup({ provider: 'echo' })).toMatchObject({
		model: 'e2',
		key_source: 'stored',
	});
	expect(t.setup({ provider: 'echo', model: '' }).model).toBe('e1');
});

test('forget removes the keys and turns talk off', () => {
	const t = talk();

	t.setup({ provider: 'echo', key: 'k1' });
	expect(t.forget()).toBe(true);
	expect(t.status()).toMatchObject({ enabled: false, ready: false });
	expect(readFileSync(t.path, 'utf8')).not.toContain('k1');
	expect(t.forget()).toBe(false);
});

test('listen refuses while off or without a key', () => {
	const t = talk();
	const on = { transcript() {}, error() {} };

	expect(() => t.listen(on)).toThrow('Talk is off');
	t.enable(true);
	expect(() => t.listen(on)).toThrow('needs a Echo key');
});

test('record pipes the recorder into the session', async () => {
	let stopped = false;

	const recorder: Recorder = (on) => {
		on.data(new Uint8Array(10));
		on.data(new Uint8Array(6));

		return { stop: () => void (stopped = true) };
	};

	const t = talk({}, recorder);
	const seen: Transcript[] = [];

	t.setup({ provider: 'echo', key: 'k1' });

	const dictation = t.record({
		transcript: (x) => seen.push(x),
		error() {},
	});

	await dictation.stop();
	expect(stopped).toBe(true);
	expect(seen).toEqual([
		{ text: '16 bytes via e1 with k1', final: true },
	]);
});
