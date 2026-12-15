import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vite-plus/test';
import {
	find_provider,
	type ProviderEntry,
	type ProviderOptions,
} from '../providers/index.ts';
import type { SandboxSettings } from '../setup/settings.ts';
import {
	create_offline_test_provider,
	offline_test_entry,
} from '../testing/offline-provider.ts';
import type { SandboxProvider } from '../types.ts';
import { read_probe_results } from './results.ts';
import { probe_image, run_probes } from './run.ts';

const dirs: string[] = [];

function folder() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-probe-run-'));
	dirs.push(dir);

	return dir;
}

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

const fake = offline_test_entry;

// A provider whose sandbox prints `stdout`, and records what became of it.
function stub(
	stdout: string,
	log: string[] = [],
	options: { destroy_fails?: boolean; seen?: ProviderOptions[] } = {},
): ProviderEntry {
	const provider: SandboxProvider = {
		id: 'stub',
		open: async (name) => {
			log.push(`open ${name.startsWith('svarness-probe-')}`);

			return {
				name,
				root: '/work',
				shell: async () => ({
					stdout,
					stderr: '',
					exit_code: 0,
					timed_out: false,
				}),
				read_file: async () => {
					throw new Error('unused');
				},
				stop: async () => {},
				destroy: async () => {
					log.push('destroy');

					if (options.destroy_fails) throw new Error('provider down');
				},
			};
		},
		list: async () => [],
		exists: async () => false,
		remove: async () => {},
	};

	return {
		...fake,
		id: 'stub',
		key: { format: 'a key' },
		load: async () => (created) => {
			options.seen?.push(created);

			return provider;
		},
	};
}

const settings = (images: string[]): SandboxSettings => ({
	providers: 'keyed',
	images: { stub: images },
	size: 'default',
	network: 'open',
	limit: Infinity,
	probe: 'change',
	user_files: true,
});

test('a probe in the offline provider finds git and tar, and deletes its sandbox', async () => {
	// Run the real script without launching every optional runtime on the host.
	const bin = folder();

	for (const name of ['sh', 'git', 'tar']) {
		const executable = execFileSync(
			'sh',
			['-c', `command -v ${name}`],
			{
				encoding: 'utf8',
			},
		);

		symlinkSync(executable.trim(), join(bin, name));
	}

	const base = folder();

	const provider = create_offline_test_provider({
		folder: base,
		path: bin,
	});

	const found = await probe_image(
		{ ...fake, load: async () => () => provider },
		{ folder: base, image: 'minimal' },
	);

	expect(found.error).toBeNull();
	expect(found.missing).toEqual([]);
	expect(found.contents).toContain('Languages: none found.');
	expect(found.contents).toContain('Tools: git, tar.');
	expect(await provider.list()).toEqual([]);
});

test('an image without git or tar is recorded with what it lacks', async () => {
	const log: string[] = [];

	const found = await probe_image(stub('cmd=node\nprobe=done', log), {
		folder: folder(),
		image: 'x',
	});

	expect(found.missing).toEqual(['git', 'tar']);
	expect(found.error).toBeNull();
	expect(log).toEqual(['open true', 'destroy']);
});

test('a probe that did not finish is an error, and the sandbox still goes', async () => {
	const log: string[] = [];

	const found = await probe_image(stub('os=Alpine', log), {
		folder: folder(),
		image: 'x',
	});

	expect(found.contents).toBeNull();
	expect(found.error).toContain('did not finish');
	expect(log).toContain('destroy');
});

test('an image that cannot start is an error, not a throw', async () => {
	const entry: ProviderEntry = {
		...fake,
		load: async () => () => {
			throw new Error('no such image');
		},
	};

	expect(
		(await probe_image(entry, { folder: folder(), image: 'x' }))
			.error,
	).toBe('no such image');
});

test('due probes run once, and again for a new image, a changed key or when forced', async () => {
	const dir = folder();
	const path = join(dir, 'sandbox-probes.json');
	const seen: string[] = [];

	const probe = async (_: ProviderEntry, o: { image: string }) => {
		seen.push(o.image);

		return {
			contents: 'Debian.',
			missing: o.image === 'bad' ? ['git'] : [],
			error: null,
			note: null,
		};
	};

	const run = (images: string[], key: string, force = false) =>
		run_probes({
			keys: { stub: key },
			settings: settings(images),
			path,
			folder: dir,
			entries: [stub('')],
			force,
			probe,
		});

	expect(await run(['a', 'bad'], 'k1')).toBe(2);
	expect(await run(['a', 'bad'], 'k1')).toBe(0);
	expect(await run(['a', 'b'], 'k1')).toBe(1);
	expect(await run(['a', 'b'], 'k2')).toBe(2);
	expect(await run(['a'], 'k2', true)).toBe(1);
	expect(seen).toEqual(['a', 'bad', 'b', 'a', 'b', 'a']);
	expect(read_probe_results(path).stub.bad.missing).toEqual(['git']);
});

test('a provider without its key, or not allowed, is not probed', async () => {
	const dir = folder();

	const base = {
		path: join(dir, 'p.json'),
		folder: dir,
		entries: [stub('')],
		probe: async () => ({
			contents: '',
			missing: [],
			error: null,
			note: null,
		}),
	};

	expect(
		await run_probes({
			...base,
			keys: {},
			settings: settings(['a']),
		}),
	).toBe(0);
	expect(
		await run_probes({
			...base,
			keys: { stub: 'k' },
			settings: { ...settings(['a']), providers: ['other'] },
		}),
	).toBe(0);
	expect(
		await run_probes({
			...base,
			keys: { stub: 'k' },
			settings: { ...settings(['a']), probe: 'off' },
		}),
	).toBe(0);
});

test('a probe sandbox that cannot be deleted is noted in the result, not passed silently', async () => {
	const found = await probe_image(
		stub('cmd=git\ncmd=tar\nprobe=done', [], { destroy_fails: true }),
		{ folder: folder(), image: 'x' },
	);

	expect(found.error).toBeNull();
	expect(found.missing).toEqual([]);
	expect(found.note).toMatch(
		/^the probe sandbox svarness-probe-\w+ at stub could not be deleted \(provider down\); \/sandbox clean deletes it$/,
	);
});

test('a probe at Docker Cloud keeps the network at none', async () => {
	const docker = find_provider('docker-cloud')!;
	const seen: ProviderOptions[] = [];

	await probe_image(
		{
			...stub('probe=done', [], { seen }),
			networks: docker.networks,
		},
		{ folder: folder(), image: 'x' },
	);
	expect(docker.networks).toEqual(['open', 'none', 'allow']);
	expect(seen[0].network).toBe('none');
});

test('a probe sandbox is given a short life, so it stops even if the delete fails', async () => {
	const seen: ProviderOptions[] = [];

	await probe_image(
		stub('probe=done', [], { seen }),
		{ folder: folder(), image: 'x' },
		1000,
	);
	expect(seen[0].longest_life_ms).toBe(1000 + 2 * 60_000);
	expect(seen[0].network).toBe('open');
});
