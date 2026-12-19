import type { ProviderEntry } from 'svarness';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test, vi } from 'vite-plus/test';
import { sandbox_command } from './commands.ts';
import { save_sandbox_key } from './setup/keys.ts';
import { SandboxSetup } from './setup/session.ts';
import { parse_sandbox_settings } from './setup/settings.ts';
import {
	create_offline_test_provider,
	offline_test_entry,
} from './testing/offline-provider.ts';
import { test_key_file } from './testing/private-file.ts';
import { git_helpers } from './testing/repo.ts';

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

const probe = async (
	_entry: ProviderEntry,
	{ image }: { image: string },
) => ({
	contents: 'Debian. Tools: git, tar.',
	missing: image === 'bare' ? ['git'] : [],
	error: null,
	note: null,
});

function setup(text: Partial<typeof stored> = {}) {
	return new SandboxSetup({
		helpers: git_helpers,
		file: test_key_file(),
		cwd: '/work',
		sandbox: () => parse_sandbox_settings({ ...stored, ...text }),
		probe,
	});
}

const run = (
	args: string,
	s: SandboxSetup,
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
	expect(run('forget daytona', s)).toMatch(
		/^Removed the stored daytona key/,
	);
	expect(s.keys()).toEqual({});
	expect(run('forget daytona', s)).toBe('No daytona key was stored.');
});

test('a network the provider cannot keep is shown as the reason', () => {
	const s = setup({ providers: 'offline-test', network: 'none' });
	s.registered_providers = () => [offline_test_entry];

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

test('only explicit selection enables a keyless provider, never an old stored key', async () => {
	const { id } = offline_test_entry;
	const seen: (string | undefined)[] = [];

	const settings = parse_sandbox_settings({
		...stored,
		images: `${id}=base`,
	});

	const file = test_key_file();

	const s = new SandboxSetup({
		helpers: git_helpers,
		file,
		cwd: '/work',
		sandbox: () => settings,
		probe: async (entry, options) => {
			seen.push(options.key);

			return probe(entry, options);
		},
	});

	save_sandbox_key(file, id, 'stale');
	s.registered_providers = () => [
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
	];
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

test('recovery after restart uses an unselected provider key despite a malformed sibling', async () => {
	const file = test_key_file();
	file.write(
		JSON.stringify({ keys: { former: 'saved', broken: null } }),
	);
	const create = vi.fn(create_offline_test_provider);
	const former: ProviderEntry = {
		...offline_test_entry,
		id: 'former',
		key: { format: 'test key' },
		load: async () => create,
	};
	const restart = () =>
		new SandboxSetup({
			helpers: git_helpers,
			file,
			cwd: '/work',
			sandbox: () =>
				parse_sandbox_settings({ ...stored, providers: 'other' }),
			builtins: [former],
		});
	const current = restart();
	expect(current.places().providers()).toEqual([]);
	await current.left_over();
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({ key: 'saved' }),
	);
	run('forget former', current);
	await restart().left_over();
	expect(create).toHaveBeenCalledOnce();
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
