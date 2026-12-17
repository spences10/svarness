import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vite-plus/test';
import { parse_sandbox_settings } from '../setup/settings.ts';
import { offline_test_entry } from '../testing/offline-provider.ts';
import { Probes } from './probes.svelte.ts';

const dirs: string[] = [];

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

const text = {
	providers: 'offline-test',
	images: 'offline-test=a, offline-test=b',
	size: 'default',
	network: 'open',
	sites: '',
	limit: 'off',
	life: 'provider',
	probe: 'change',
};

test('a request made while probing goes round again with the settings then', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-probes-'));
	dirs.push(dir);

	let stored = text;
	const seen: string[] = [];
	let release = () => {};
	const gate = new Promise<void>((resolve) => (release = resolve));

	const probes = new Probes({
		path: join(dir, 'sandbox-probes.json'),
		folder: dir,
		keys: () => ({}),
		settings: () => parse_sandbox_settings(stored),
		entries: () => [offline_test_entry],
		probe: async (_entry, { image }) => {
			seen.push(image);
			await gate;

			return {
				contents: 'Debian.',
				missing: [],
				error: null,
				note: null,
			};
		},
	});

	const first = probes.run();

	expect(probes.running).toBe(true);
	stored = {
		...text,
		images: 'offline-test=a, offline-test=b, offline-test=c',
	};
	expect(await probes.run()).toBe(0);
	release();
	expect(await first).toBe(3);
	expect(seen).toEqual(['a', 'b', 'c']);
	expect(probes.running).toBe(false);
	expect(Object.keys(probes.results['offline-test'])).toEqual([
		'a',
		'b',
		'c',
	]);
});
