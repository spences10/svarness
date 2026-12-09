import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { talk_keys, talk_path } from './store.ts';

const roots: string[] = [];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

test('talk_keys lists the speech providers’ keys without touching the file', () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-talk-'));
	roots.push(dir);
	const auth = join(dir, 'auth.json');

	expect(talk_keys(auth)).toEqual([]);

	writeFileSync(
		talk_path(auth),
		JSON.stringify({
			enabled: true,
			providers: {
				deepgram: { key: 'stored-talk-key-1', model: 'nova' },
				local: { endpoint: 'http://localhost:9000' },
			},
		}),
	);

	expect(talk_keys(auth)).toEqual(['stored-talk-key-1']);
});
