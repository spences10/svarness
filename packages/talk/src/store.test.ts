import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stored_secrets, talk_path } from '@svarness/model/auth-file';

const roots: string[] = [];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

test('stored_secrets lists the speech providers’ keys without touching the file', () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-talk-'));
	roots.push(dir);
	const auth = join(dir, 'auth.json');

	expect(stored_secrets(auth)).toEqual([]);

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

	expect(stored_secrets(auth)).toEqual(['stored-talk-key-1']);
});
