import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vite-plus/test';
import {
	builtin_providers,
	find_provider,
	sandbox_providers,
} from './index.ts';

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

test('the lazy Daytona adapter uses the host sender only for commands and forwards cancellation', async () => {
	using send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({
			id: 'id-1',
			name: 'svarness-ada',
			state: 'started',
			toolboxProxyUrl: 'https://toolbox.example',
		}),
	);

	const controller = new AbortController();

	const entries = builtin_providers(async (url, init) => {
		const request = new Request(url, init);

		expect(request.url).toBe(
			'https://toolbox.example/id-1/process/execute',
		);
		expect(request.headers.get('Authorization')).toBe(
			'Bearer synthetic',
		);
		expect(await request.json()).toMatchObject({ timeout: 60 });
		controller.abort();
		request.signal.throwIfAborted();

		return Response.json({});
	});

	const create = await entries
		.find((entry) => entry.id === 'daytona')!
		.load();

	const provider = create({ folder: '.', key: 'synthetic' });

	await expect(
		provider.open('ada', controller.signal),
	).rejects.toMatchObject({ name: 'AbortError' });
	expect(send).toHaveBeenCalledTimes(1);
});

test.each(sandbox_providers)(
	'$id loads its own adapter',
	async (entry) => {
		const folder = await mkdtemp(
			join(tmpdir(), 'svarness-providers-'),
		);

		try {
			const create = await entry.load();
			const provider = create({ folder, key: 'user:synthetic' });

			expect(provider.id).toBe(entry.id);
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	},
);
