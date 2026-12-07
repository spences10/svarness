// Which providers the coordinator may use, from the stored keys and the
// settings, and each one built from the providers list.
import {
	sandbox_providers,
	type NetworkKind,
	type ProviderEntry,
	type ProviderOptions,
} from '../providers';
import type { SandboxNetwork, SandboxProvider } from '../types';
import type { SandboxKeys } from './keys';
import { SandboxLimits, managed } from './managed';
import type { SandboxSettings } from './settings';

/** A provider the coordinator may use, with what it is built with. */
export type ReadyProvider = {
	entry: ProviderEntry;
	options: Omit<ProviderOptions, 'folder'>;
};

/** A provider left out, and why, for `/sandbox`. */
export type SkippedProvider = {
	entry: ProviderEntry;
	reason: string;
};

export type SandboxPlan = {
	ready: ReadyProvider[];
	skipped: SkippedProvider[];
};

const network_kind = (network: SandboxNetwork): NetworkKind =>
	network === 'open' || network === 'none' ? network : 'allow';

function allowed(entry: ProviderEntry, settings: SandboxSettings) {
	return settings.providers === 'keyed'
		? entry.key !== undefined
		: settings.providers.includes(entry.id);
}

/**
 * Providers with a key (or needing none) that the settings allow, with
 * an image where they have no default of their own, and whose network
 * setting they can keep. Never offers one it cannot open.
 */
export function sandbox_plan(
	keys: SandboxKeys,
	settings: SandboxSettings,
	entries: readonly ProviderEntry[] = sandbox_providers,
): SandboxPlan {
	const plan: SandboxPlan = { ready: [], skipped: [] };
	const kind = network_kind(settings.network);

	for (const entry of entries) {
		const key = keys[entry.id];
		let reason: string | undefined;

		if (!allowed(entry, settings)) {
			if (key) reason = 'not in Sandbox providers (F2)';
		} else if (entry.key && !key)
			reason = `no key: /sandbox key ${entry.id}`;
		else if (entry.image_required && !settings.images[entry.id])
			reason = `no ${entry.image}: Sandbox images (F2)`;
		else if (!entry.networks.includes(kind))
			reason = `cannot keep the Sandbox network setting (${kind})`;
		else
			plan.ready.push({
				entry,
				options: {
					key,
					image: settings.images[entry.id],
					size: entry.sizes ? settings.size : undefined,
					network: settings.network,
					longest_life_ms: settings.longest_life_ms,
				},
			});

		if (reason) plan.skipped.push({ entry, reason });
	}

	return plan;
}

export type BuiltProvider = {
	entry: ProviderEntry;
	provider: SandboxProvider;
};

/**
 * Builds the ready providers. They share `limits`, which keeps the most
 * open at once and the longest life, and records each sandbox's time.
 */
export async function build_providers(
	ready: readonly ReadyProvider[],
	folder: string,
	limits: SandboxLimits,
): Promise<BuiltProvider[]> {
	return Promise.all(
		ready.map(async ({ entry, options }) => {
			const create = await entry.load();

			return {
				entry,
				provider: managed(create({ folder, ...options }), limits),
			};
		}),
	);
}

/**
 * Every provider with a stored key, whatever the settings say, built
 * with the key alone: for listing and deleting svarness's sandboxes.
 */
export async function keyed_providers(
	keys: SandboxKeys,
	folder: string,
	entries: readonly ProviderEntry[] = sandbox_providers,
): Promise<BuiltProvider[]> {
	return Promise.all(
		entries.flatMap((entry) => {
			const key = keys[entry.id];

			return entry.key && key
				? [
						entry.load().then((create) => ({
							entry,
							provider: create({ folder, key }),
						})),
					]
				: [];
		}),
	);
}
