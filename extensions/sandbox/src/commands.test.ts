import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, expect, test } from 'vite-plus/test';
import { sandbox_command } from './commands.ts';
import type { ProviderEntry } from './providers/index.ts';
import { save_sandbox_key } from './setup/keys.ts';
import { SandboxSetup } from './setup/session.ts';
import { parse_sandbox_settings } from './setup/settings.ts';
import { offline_test_entry } from './testing/offline-provider.ts';

const roots: string[] = [];

const stored = {
	providers: '',
	images: '',
	size: 'default',
	network: 'open',
	sites: '',
	limit: 'off',
	life: 'provider',
	probe: 'change',
};

// Probes without a provider: an image named bare lacks git.
const probe = async (
	_entry: ProviderEntry,
	{ image }: { image: string },
) => ({
	contents: 'Debian. Tools: git, tar.',
	missing: image === 'bare' ? ['git'] : [],
	error: null,
	note: null,
});

function auth_path() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-sandbox-cmd-'));
	roots.push(dir);

	return join(dir, 'auth.json');
}

function setup(
	text: Partial<typeof stored> = {},
	providers?: readonly ProviderEntry[],
) {
	return new SandboxSetup({
		auth_path: auth_path(),
		cwd: '/work',
		sandbox: () => parse_sandbox_settings({ ...stored, ...text }),
		probe,
		providers,
	});
}

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

const run = (
	args: string,
	s: SandboxSetup | undefined,
	panel: Parameters<typeof sandbox_command>[2] = async () => {
		throw new Error('Unexpected panel');
	},
) => sandbox_command(args, s, panel, new AbortController().signal);

test('/sandbox says which providers agents may use, never a key', () => {
	const s = setup();

	expect(run('', s)).toContain(
		'Daytona (daytona) · no key: /sandbox key daytona',
	);

	s.save('daytona', 'dtn_secret');

	const status = run('status', s);

	expect(status).toContain(
		"Daytona (daytona) · ready · network: open (the provider's default access)",
	);
	expect(status).toContain(s.path);
	expect(status).not.toContain('dtn_secret');
});

test('/sandbox key chooses a provider and retries without exposing the key', async () => {
	const s = setup();
	const prompts: string[] = [];

	const result = await run('key', s, async (spec) => {
		prompts.push(spec.kind);

		if (spec.kind === 'pick') return 'docker-cloud';

		if (!spec.error) return 'invalid-secret';
		expect(spec.error).toContain('A Docker Cloud key');
		expect(JSON.stringify(spec)).not.toContain('invalid-secret');

		return 'person:example';
	});

	expect(prompts).toEqual(['pick', 'secret', 'secret']);
	expect(result).not.toContain('person:example');
	expect(s.keys()).toEqual({ 'docker-cloud': 'person:example' });
	await expect(run('key fake', s)).rejects.toThrow(
		'No sandbox provider fake',
	);
	expect(() => s.save('daytona', '')).toThrow('Daytona needs a key.');
});

test('/sandbox forget removes the stored key', () => {
	const s = setup();

	s.save('daytona', 'dtn_secret');
	expect(run('forget daytona', s)).toStartWith(
		'Removed the stored daytona key',
	);
	expect(s.keys()).toEqual({});
	expect(run('forget daytona', s)).toBe('No daytona key was stored.');
});

test('a network the provider cannot keep is shown as the reason', () => {
	const s = setup({ providers: 'offline-test', network: 'none' }, [
		offline_test_entry,
	]);

	expect(run('', s)).toContain(
		'Offline test provider (offline-test) · cannot keep the Sandbox network setting (none)',
	);
});

test('a provider id that no longer exists in the settings is ignored and named', () => {
	const s = setup({ providers: 'fake, daytona' });

	s.save('daytona', 'dtn_secret');

	const status = run('', s);

	expect(status).toContain('Daytona (daytona) · ready');
	expect(status).toContain(
		'Not a sandbox provider, so ignored in Sandbox providers (F2): fake. Providers: docker-cloud, daytona.',
	);
	expect(status).not.toContain('(fake)');
	expect(s.plan()?.ready.map((r) => r.entry.id)).toEqual(['daytona']);
});

test('a provider with no default image is shown as needing one', () => {
	const s = setup();

	s.save('docker-cloud', 'someone:dckr_pat_SECRET');

	expect(run('', s)).toContain(
		'Docker Cloud Sandboxes (docker-cloud) · no image: Sandbox images (F2)',
	);

	const named = setup({ images: 'docker-cloud=node:22-alpine' });

	named.save('docker-cloud', 'someone:dckr_pat_SECRET');

	expect(run('', named)).toContain(
		'Docker Cloud Sandboxes (docker-cloud) · ready',
	);
});

test('invalid or duplicate sandbox providers reject the entire file', () => {
	const s = setup({ providers: 'offline-test' });
	const entry = offline_test_entry;

	for (const id of [
		'daytona',
		'here',
		'worktree',
		'../bad',
		'constructor',
		entry.id,
	])
		expect(() =>
			s.add_providers([entry, { ...entry, id }]),
		).toThrow();

	for (const invalid of [
		{ key: { format: 'secret' } },
		{ load: false },
		{ networks: [] },
	])
		// SAFETY: an untyped JavaScript extension can submit these values.
		expect(() =>
			s.add_providers([{ ...entry, ...invalid } as never]),
		).toThrow('Invalid sandbox provider');
	expect(s.places().providers()).toEqual([]);
	const candidate = { ...entry };
	s.add_providers([candidate]);
	candidate.id = 'daytona';
	expect(s.places().providers()).toEqual([entry.id]);
	expect(() => s.add_providers([entry])).toThrow('already taken');
});

test('only explicit selection enables a keyless provider, never an old stored key', async () => {
	const { id } = offline_test_entry;
	const seen: (string | undefined)[] = [];

	const settings = parse_sandbox_settings({
		...stored,
		images: `${id}=base`,
	});

	const s = new SandboxSetup({
		auth_path: auth_path(),
		cwd: '/work',
		sandbox: () => settings,
		probe: async (entry, options) => {
			seen.push(options.key);

			return probe(entry, options);
		},
	});

	save_sandbox_key(s.path, id, 'stale');
	s.add_providers([
		{
			...offline_test_entry,
			load: async () => {
				const create = await offline_test_entry.load();

				return (options) => {
					seen.push(options.key);

					return create(options);
				};
			},
		},
	]);
	expect(s.places().providers()).toEqual([]);
	expect(run('', s)).toContain(`add ${id} to Sandbox providers (F2)`);
	expect(await s.probes.run()).toBe(0);
	await s.left_over();
	expect(seen).toEqual([]);
	settings.providers = [id];
	await expect(run(`key ${id}`, s)).rejects.toThrow(
		'No sandbox provider',
	);
	expect(s.plan()?.ready[0].options.key).toBeUndefined();
	expect(await s.probes.run()).toBe(1);
	await s.left_over();
	expect(seen).toEqual([undefined, undefined]);
});

test('clean-up with no keys asks no provider', async () => {
	expect(await setup().left_over()).toEqual({
		sandboxes: [],
		failed: [],
	});
	expect(
		await run('clean', setup(), async (spec, signal) => {
			expect(spec.kind).toBe('busy');

			return new Promise((resolve) =>
				signal?.addEventListener('abort', () => resolve(undefined)),
			);
		}),
	).toBe('No sandboxes left from this workspace.');
	expect(() => run('nope', setup())).toThrow('Usage:');
	expect(() => run('', undefined)).toThrow('offline demo');
});

async function idle(s: SandboxSetup) {
	while (s.probes.running) await sleep(5);
}

test('/sandbox probe needs listed images, and saving a key probes them in the background', async () => {
	expect(() => run('probe', setup())).toThrow('No images to probe');

	const s = setup({ images: 'docker-cloud=bare, docker-cloud=good' });

	s.save('docker-cloud', 'someone:dckr_pat_SECRET');
	await idle(s);

	const status = run('', s);

	expect(status).toContain(
		'docker-cloud bare · not used · no git, which the hand-in runs',
	);
	expect(status).toContain(
		'docker-cloud good · passed · Debian. Tools: git, tar.',
	);
	expect(status).toContain(
		"Docker Cloud Sandboxes (docker-cloud) · ready · network: open (the provider's default access) · image good: Debian. Tools: git, tar.",
	);
	expect(status).not.toContain('SECRET');
	expect(s.plan()?.ready[0].options.image).toBe('good');
});

test('/sandbox probe probes again what On change would leave', async () => {
	const s = setup({ images: 'docker-cloud=good' });

	s.save('docker-cloud', 'someone:dckr_pat_SECRET');
	await idle(s);

	const before = s.probes.results['docker-cloud'].good.at;

	await sleep(5);
	expect(run('probe', s)).toContain('in the background');
	await idle(s);
	expect(s.probes.results['docker-cloud'].good.at).toBeGreaterThan(
		before,
	);
});
