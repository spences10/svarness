import { Talk, type SpeechProvider } from '@svarness/talk';
import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { talk as talk_extension } from './index.ts';
import { web_extensions } from '../index.ts';
import { talk_web_state } from './web.ts';

let dir: string;

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const keyed: SpeechProvider = {
	id: 'keyed',
	name: 'Keyed',
	streams: true,
	key: 'required',
	defaults: { endpoint: 'https://speech.example/v1', model: 'm' },
	env_keys: () => [],
	open: () => ({ send() {}, finish: async () => {}, cancel() {} }),
};

function talk() {
	dir = mkdtempSync(join(tmpdir(), 'svarness-talk-web-'));

	return new Talk({
		auth_path: join(dir, 'auth.json'),
		providers: [keyed],
		env: {},
	});
}

test('the page is told how to turn talk on, and where audio goes once it is', () => {
	const t = talk();

	expect(talk_web_state(t)).toEqual({
		ready: false,
		note: 'Talk is not set up. Run /talk setup in the terminal.',
	});

	t.setup({ provider: 'keyed', key: 'k' });
	expect(talk_web_state(t)).toEqual({
		ready: true,
		note: 'Hold Space to dictate · audio goes to speech.example',
	});

	t.enable(false);
	expect(talk_web_state(t).note).toBe(
		'Talk is off. Run /talk on in the terminal.',
	);

	expect(talk_web_state(undefined).ready).toBe(false);
});

test('talk has a part in the browser twin, with its own id', () => {
	const t = talk();

	expect(
		web_extensions([{ extension: talk_extension, state: t }]).map(
			(e) => e.id,
		),
	).toEqual(['talk']);
});
