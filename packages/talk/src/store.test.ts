import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stored_secrets, talk_path } from '@svarness/model/auth-file';
import { read_talk_file } from './store.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-talk-'));
});

afterEach(() => rmSync(dir, { recursive: true }));

test('malformed JSON or invalid settings leave talk off', () => {
	const path = talk_path(join(dir, 'auth.json'));
	const off = { enabled: false, providers: {} };

	for (const text of ['not json', 'null', '{"enabled":"yes"}']) {
		writeFileSync(path, text);
		expect(read_talk_file(path)).toEqual(off);
	}
});

test('talk reads provider settings and stored_secrets lists only keys', () => {
	const auth = join(dir, 'auth.json');

	const file = {
		enabled: true,
		providers: {
			deepgram: { key: 'stored-talk-key-1', model: 'nova' },
			local: { endpoint: 'http://localhost:9000' },
		},
	};

	expect(stored_secrets(auth)).toEqual([]);
	writeFileSync(talk_path(auth), JSON.stringify(file));
	expect(stored_secrets(auth)).toEqual(['stored-talk-key-1']);
	expect(read_talk_file(talk_path(auth))).toEqual(file);
});
