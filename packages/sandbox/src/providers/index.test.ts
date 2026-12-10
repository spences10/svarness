import { expect, test } from 'vite-plus/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { find_provider, sandbox_providers } from './index.ts';

test('every provider has a folder named by its id', () => {
	for (const entry of sandbox_providers)
		expect(entry.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test('every provider the app can select is a remote one with a key', () => {
	expect(sandbox_providers.map((entry) => entry.id)).toEqual([
		'docker-cloud',
		'daytona',
	]);

	for (const entry of sandbox_providers)
		expect(entry.key, entry.id).toBeDefined();
});

test.each(['fake', 'offline-test'])(
	'%s is not a provider the app can find',
	(id) => {
		expect(find_provider(id)).toBeUndefined();
	},
);

test('a provider loads when it is used', async () => {
	const folder = await mkdtemp(join(tmpdir(), 'svarness-providers-'));

	try {
		const create = await find_provider('daytona')?.load();
		const provider = create?.({ folder, key: 'k' });

		expect(provider?.id).toBe('daytona');
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
