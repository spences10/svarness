import { expect, test } from 'vite-plus/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { find_provider, sandbox_providers } from './index.ts';

test('every provider has a folder named by its id', () => {
	for (const entry of sandbox_providers)
		expect(entry.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test('a provider loads when it is used', async () => {
	const folder = await mkdtemp(join(tmpdir(), 'svarness-providers-'));

	try {
		const create = await find_provider('fake')?.load();
		const provider = create?.({ folder });

		expect(provider?.id).toBe('fake');
		await provider?.open('one');
		expect(await provider?.list()).toEqual([{ name: 'one' }]);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
