import { afterEach, expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProbeResult } from '../probe/results.ts';
import {
	sandbox_providers,
	type ProviderEntry,
} from '../providers/index.ts';
import {
	create_offline_test_provider,
	offline_test_entry,
} from '../testing/offline-provider.ts';
import { sandbox_text } from './describe.ts';
import { SandboxLimits } from './managed.ts';
import {
	build_providers,
	keyed_providers,
	sandbox_plan,
} from './plan.ts';
import type { SandboxSettings } from './settings.ts';
import { left_over, sandbox_name } from './workspace.ts';

const fake = offline_test_entry;

// The offline provider, as if it took a key and could keep any network.
const keyed: ProviderEntry = {
	...fake,
	id: 'keyed',
	label: 'Keyed',
	key: { format: 'a key' },
	networks: ['open', 'none', 'allow'],
};

const open_only: ProviderEntry = {
	...keyed,
	id: 'open-only',
	label: 'Open only',
	networks: ['open'],
};

// As if it had no image of its own, like Docker Cloud.
const needs_image: ProviderEntry = {
	...keyed,
	id: 'needs-image',
	label: 'Needs an image',
	image_required: true,
};

const settings: SandboxSettings = {
	providers: 'keyed',
	images: { keyed: ['snap'] },
	size: '2',
	network: 'open',
	limit: 2,
	probe: 'change',
	longest_life_ms: 60_000,
	user_files: true,
};

const folders: string[] = [];

async function folder() {
	const made = await mkdtemp(join(tmpdir(), 'svarness-plan-'));
	folders.push(made);

	return made;
}

afterEach(async () => {
	for (const made of folders.splice(0))
		await rm(made, { recursive: true, force: true });
});

test('only providers with a key are ready, built with their settings', () => {
	const plan = sandbox_plan({ keyed: 'k1' }, settings, [
		fake,
		keyed,
		open_only,
	]);

	expect(plan.ready).toEqual([
		{
			entry: keyed,
			options: {
				key: 'k1',
				image: 'snap',
				size: undefined,
				network: 'open',
				longest_life_ms: 60_000,
			},
		},
	]);
	expect(plan.skipped.map((s) => [s.entry.id, s.reason])).toEqual([
		['open-only', 'no key: /sandbox key open-only'],
	]);
});

test('a provider that cannot keep the network setting is not offered', () => {
	const plan = sandbox_plan(
		{ keyed: 'k1', 'open-only': 'k2' },
		{ ...settings, network: { allow: ['github.com'] } },
		[keyed, open_only],
	);

	expect(plan.ready.map((r) => r.entry.id)).toEqual(['keyed']);
	expect(plan.skipped[0].reason).toBe(
		'cannot keep the Sandbox network setting (allow)',
	);
	expect(sandbox_text(plan.ready)).toContain(
		'keyed (Keyed; network: only github.com; image snap',
	);
});

test('a provider with no image of its own is not offered without one', () => {
	const entries = [keyed, needs_image];
	const keys = { keyed: 'k1', 'needs-image': 'k2' };

	const without = sandbox_plan(keys, settings, entries);

	expect(without.ready.map((r) => r.entry.id)).toEqual(['keyed']);
	expect(without.skipped.map((s) => [s.entry.id, s.reason])).toEqual([
		['needs-image', 'no image: Sandbox images (F2)'],
	]);

	const named = sandbox_plan(
		keys,
		{
			...settings,
			images: {
				...settings.images,
				'needs-image': ['node:22-alpine'],
			},
		},
		entries,
	);

	expect(
		named.ready.map((r) => [r.entry.id, r.options.image]),
	).toEqual([
		['keyed', 'snap'],
		['needs-image', 'node:22-alpine'],
	]);
});

test('a named list limits providers, and one needing no key must be named', () => {
	const plan = sandbox_plan(
		{ keyed: 'k1' },
		{ ...settings, providers: ['offline-test'] },
		[fake, keyed],
	);

	expect(plan.ready.map((r) => r.entry.id)).toEqual(['offline-test']);
	expect(plan.skipped.map((s) => s.reason)).toEqual([
		'not in Sandbox providers (F2)',
	]);
});

test('the model is told nothing when no provider is ready', () => {
	expect(sandbox_text([])).toBe('');
	expect(
		sandbox_text(
			sandbox_plan({ keyed: 'k1' }, settings, [keyed]).ready,
		),
	).toStartWith(
		"Sandbox providers an agent can run in: keyed (Keyed; network: open (the provider's default access); image snap, not probed: what it has is unknown, so check before assuming a tool).",
	);
});

test('the selectable providers are all remote, and the model is told so', () => {
	expect(sandbox_providers.map((entry) => entry.id)).toEqual([
		'docker-cloud',
		'daytona',
	]);

	const plan = sandbox_plan(
		{ daytona: 'd', 'docker-cloud': 'c' },
		{
			...settings,
			providers: ['docker-cloud', 'daytona'],
			images: { 'docker-cloud': ['node:22'] },
		},
	);

	const text = sandbox_text(plan.ready);

	expect(text).toContain(
		"daytona (Daytona; network: open (the provider's default access))",
	);
	expect(text).toContain(
		"docker-cloud (Docker Cloud Sandboxes; network: open (the provider's default access); image node:22, not probed",
	);
	expect(text).toContain(
		"Set workspace to docker-cloud or daytona for untrusted code or when you need its network policy. There, the host's model and sandbox provider keys and denylisted files stay out.",
	);
	expect(text).not.toContain('trusted tests');
});

const real_keys = { daytona: 'd', 'docker-cloud': 'c' };

const with_sites = (...allow: string[]): SandboxSettings => ({
	...settings,
	providers: ['docker-cloud', 'daytona'],
	images: { 'docker-cloud': ['node:22'] },
	network: { allow },
});

test('a sites list Docker cannot keep skips Docker, and the model is not told it', () => {
	const plan = sandbox_plan(real_keys, with_sites('*.npmjs.org'));

	expect(plan.ready.map((r) => r.entry.id)).toEqual(['daytona']);
	expect(plan.skipped.map((s) => [s.entry.id, s.reason])).toEqual([
		[
			'docker-cloud',
			'cannot keep Sandbox sites (F2): "*.npmjs.org" is not a host name such as example.com (no wildcard, port, scheme, path or IP address)',
		],
	]);
	expect(sandbox_text(plan.ready)).not.toContain('docker-cloud');
});

test('plain hosts are kept by both, and Docker is told each is exact', () => {
	const plan = sandbox_plan(
		real_keys,
		with_sites('Registry.npmjs.org', 'github.com'),
	);

	expect(plan.ready.map((r) => r.entry.id)).toEqual([
		'docker-cloud',
		'daytona',
	]);

	const text = sandbox_text(plan.ready);

	expect(text).toContain(
		'docker-cloud (Docker Cloud Sandboxes; network: only Registry.npmjs.org, github.com (each site is exact: github.com does not allow api.github.com',
	);
	expect(text).toContain(
		'daytona (Daytona; network: only Registry.npmjs.org, github.com)',
	);
});

test.each(['fake', 'no-such-provider'])(
	'a provider id that does not exist (%s) in the settings is never run and is reported',
	(id) => {
		const plan = sandbox_plan(
			{ daytona: 'd' },
			{ ...settings, providers: [id] },
		);

		expect(plan.ready).toEqual([]);
		expect(plan.unknown).toEqual([id]);
		expect(sandbox_text(plan.ready)).toBe('');
	},
);

test('an id left in the settings does not stop the providers named beside it', () => {
	const plan = sandbox_plan(
		{ daytona: 'd' },
		{ ...settings, providers: ['fake', 'daytona'] },
	);

	expect(plan.ready.map((r) => r.entry.id)).toEqual(['daytona']);
	expect(plan.unknown).toEqual(['fake']);
});

const result = (over: Partial<ProbeResult> = {}): ProbeResult => ({
	at: 1,
	key_id: '',
	contents: 'Debian. Languages: node 22.1.',
	missing: [],
	error: null,
	note: null,
	...over,
});

const listed = (...images: string[]) => ({
	...settings,
	images: { 'needs-image': images },
});

test('the first listed image that passed is used, and the model is told what it has', () => {
	const plan = sandbox_plan(
		{ 'needs-image': 'k' },
		listed('a', 'b', 'c'),
		[needs_image],
		{
			'needs-image': {
				a: result({ missing: ['git'] }),
				b: result(),
				c: result({ contents: 'Alpine.' }),
			},
		},
	);

	expect(plan.ready[0].options.image).toBe('b');
	expect(plan.ready[0].image_contents).toBe(
		'Debian. Languages: node 22.1.',
	);
	expect(sandbox_text(plan.ready)).toContain(
		'image b: Debian. Languages: node 22.1.',
	);
});

test('an image not probed yet is used, after one that passed', () => {
	const entries = [needs_image];
	const keys = { 'needs-image': 'k' };

	expect(
		sandbox_plan(keys, listed('a', 'b'), entries, {
			'needs-image': { b: result() },
		}).ready[0].options.image,
	).toBe('b');
	expect(
		sandbox_plan(keys, listed('a', 'b'), entries, {
			'needs-image': { a: result({ error: 'x' }) },
		}).ready[0].options.image,
	).toBe('b');

	const plan = sandbox_plan(keys, listed('a'), entries);

	expect(plan.ready[0].options.image).toBe('a');
	expect(plan.ready[0].image_contents).toBeUndefined();
});

test('a provider whose listed images all failed is skipped, with each reason', () => {
	const plan = sandbox_plan(
		{ 'needs-image': 'k', keyed: 'k' },
		{
			...settings,
			images: { 'needs-image': ['a', 'b'], keyed: ['c'] },
		},
		[needs_image, keyed],
		{
			'needs-image': {
				a: result({ missing: ['git', 'tar'] }),
				b: result({ error: 'no such image' }),
			},
			keyed: { c: result({ missing: ['tar'] }) },
		},
	);

	expect(plan.ready).toEqual([]);
	expect(plan.skipped.map((s) => s.reason)).toEqual([
		'no usable image in Sandbox images (F2): a: no git or tar, which the hand-in runs; b: probe failed: no such image',
		'no usable image in Sandbox images (F2): c: no tar, which the hand-in runs',
	]);
});

test('built providers share the limit; clean-up finds only this workspace', async () => {
	const base = await folder();
	const limits = new SandboxLimits(1, 60_000);
	const plan = sandbox_plan({ keyed: 'k1' }, settings, [keyed]);
	const [built] = await build_providers(plan.ready, base, limits);

	const ada = await built.provider.open(
		sandbox_name('/work/a', 'ada'),
	);

	await rejects(
		built.provider.open(sandbox_name('/work/a', 'bo')),
		/Sandboxes at once \(F2\) allows 1/,
	);
	await ada.stop();
	await built.provider.open(sandbox_name('/work/b', 'cy'));

	const providers = await keyed_providers({ keyed: 'k1' }, base, [
		keyed,
	]);

	const found = await left_over(providers, '/work/a');

	expect(found.sandboxes).toEqual([
		{
			provider: 'keyed',
			label: 'Keyed',
			name: sandbox_name('/work/a', 'ada'),
			agent: 'ada',
		},
	]);
	expect(
		(await left_over(providers, '/work/a', new Set(['ada'])))
			.sandboxes,
	).toEqual([]);
	expect(
		(
			await left_over(
				providers,
				'/work/a',
				new Set(),
				(name) => name === sandbox_name('/work/a', 'ada'),
			)
		).sandboxes,
	).toEqual([]);
});

test('reload lists only inactive agent sandboxes labelled with its session', async () => {
	const name = (agent: string) => sandbox_name('/work/a', agent);

	const listed = [
		{ name: name('own'), session: 'one' },
		{ name: name('other'), session: 'two' },
		{ name: name('legacy') },
		{ name: name('live'), session: 'one' },
		{ name: name('claimed'), session: 'one' },
		{ name: 'svarness-probe-example' },
		{ name: sandbox_name('/work/b', 'outside'), session: 'one' },
	];

	const provider = {
		...create_offline_test_provider({ folder: await folder() }),
		list: async () => listed,
	};

	const scan = async (session?: string) =>
		(
			await left_over(
				[{ entry: keyed, provider }],
				'/work/a',
				new Set(['live']),
				(n) => n === name('claimed'),
				false,
				session,
			)
		).sandboxes.map((s) => s.name);

	expect(await scan('one')).toEqual([name('own')]);
	expect(await scan('fresh')).toEqual([]);
	expect(await scan()).toEqual([
		name('own'),
		name('other'),
		name('legacy'),
		'svarness-probe-example',
	]);
});

test("clean-up lists image probes' sandboxes, unless this session is probing", async () => {
	const base = await folder();
	const plan = sandbox_plan({ keyed: 'k1' }, settings, [keyed]);

	const [built] = await build_providers(
		plan.ready,
		base,
		new SandboxLimits(Infinity, 60_000),
	);

	await built.provider.open('svarness-probe-abc12345');
	await built.provider.open(sandbox_name('/work/a', 'ada'));

	const providers = await keyed_providers({ keyed: 'k1' }, base, [
		keyed,
	]);

	const found = await left_over(providers, '/work/a');

	expect(
		found.sandboxes.map((s) => [s.name, s.agent, s.probe]),
	).toEqual(
		expect.arrayContaining([
			['svarness-probe-abc12345', '', true],
			[sandbox_name('/work/a', 'ada'), 'ada', undefined],
		]),
	);
	expect(found.sandboxes).toHaveLength(2);
	expect(
		(
			await left_over(
				providers,
				'/work/a',
				new Set(),
				() => false,
				true,
			)
		).sandboxes.map((s) => s.agent),
	).toEqual(['ada']);
});
