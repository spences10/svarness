import { afterEach, expect, test } from 'bun:test';
import { rejects } from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { find_provider, type ProviderEntry } from '../providers';
import { sandbox_text } from './describe';
import { SandboxLimits } from './managed';
import {
	build_providers,
	keyed_providers,
	sandbox_plan,
} from './plan';
import type { SandboxSettings } from './settings';
import { left_over, sandbox_name } from './workspace';

const fake = find_provider('fake')!;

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
	images: { keyed: 'snap' },
	size: '2',
	network: 'open',
	limit: 2,
	longest_life_ms: 60_000,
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
		'keyed (Keyed; network: only github.com)',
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
			images: { ...settings.images, 'needs-image': 'node:22-alpine' },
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
		{ ...settings, providers: ['fake'] },
		[fake, keyed],
	);

	expect(plan.ready.map((r) => r.entry.id)).toEqual(['fake']);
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
		"Sandbox providers an agent can run in: keyed (Keyed; network: open (the provider's default access)).",
	);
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
