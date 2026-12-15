// Which providers the coordinator may use, from the stored keys and the
// settings, and each one built from the providers list.
import {
	image_status,
	type ProbeResult,
	type ProbeResults,
} from '../probe/results.ts';
import {
	sandbox_providers,
	type NetworkKind,
	type ProviderEntry,
	type ProviderOptions,
} from '../providers/index.ts';
import type { SandboxNetwork, SandboxProvider } from '../types.ts';
import type { SandboxKeys } from './keys.ts';
import { SandboxLimits, managed } from './managed.ts';
import type { SandboxSettings } from './settings.ts';

/** A provider the coordinator may use, with what it is built with. */
export type ReadyProvider = {
	entry: ProviderEntry;
	options: Omit<ProviderOptions, 'folder'>;
	/** What the probe found in `options.image`; absent: not probed. */
	image_contents?: string;
};

/** A provider left out, and why, for `/sandbox`. */
export type SkippedProvider = {
	entry: ProviderEntry;
	reason: string;
};

export type SandboxPlan = {
	ready: ReadyProvider[];
	skipped: SkippedProvider[];
	/**
	 * Ids named in Sandbox providers that are not a provider, such as
	 * one that was removed. Never run; `/sandbox` says so.
	 */
	unknown: string[];
};

const network_kind = (network: SandboxNetwork): NetworkKind =>
	network === 'open' || network === 'none' ? network : 'allow';

/** Why `entry` cannot keep the Sandbox sites list; undefined when it can. */
const sites_reason = (
	entry: ProviderEntry,
	network: SandboxNetwork,
) =>
	network === 'open' || network === 'none'
		? undefined
		: entry.check_sites(network.allow);

// Extension providers are keyless even if their id occurs in a keys file.
export const provider_key = (
	entry: ProviderEntry,
	keys: SandboxKeys,
) => (entry.key ? keys[entry.id] : undefined);

export function provider_allowed(
	entry: ProviderEntry,
	settings: SandboxSettings,
) {
	return settings.providers === 'keyed'
		? entry.key !== undefined
		: settings.providers.includes(entry.id);
}

type ImageChoice = {
	image?: string;
	contents?: string;
	/** Set when the listed images cannot be used. */
	reason?: string;
};

/**
 * The image a provider starts from: the first listed one that passed
 * its probe, else the first not probed yet, never one that failed.
 * Nothing listed leaves the provider's own default.
 */
function choose_image(
	listed: readonly string[],
	results: Readonly<Record<string, ProbeResult>>,
): ImageChoice {
	const statuses = listed.map((image) => ({
		image,
		status: image_status(results[image]),
	}));

	for (const { image, status } of statuses)
		if (status.state === 'passed')
			return { image, contents: status.contents };

	const unprobed = statuses.find(
		(s) => s.status.state === 'unprobed',
	);

	if (unprobed) return { image: unprobed.image };

	if (!statuses.length) return {};

	return {
		reason: `no usable image in Sandbox images (F2): ${statuses
			.map(
				({ image, status }) =>
					`${image}: ${status.state === 'failed' ? status.reason : ''}`,
			)
			.join('; ')}`,
	};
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
	results: ProbeResults = {},
): SandboxPlan {
	const plan: SandboxPlan = {
		ready: [],
		skipped: [],
		unknown:
			settings.providers === 'keyed'
				? []
				: settings.providers.filter(
						(id) => !entries.some((entry) => entry.id === id),
					),
	};

	const kind = network_kind(settings.network);

	for (const entry of entries) {
		const key = provider_key(entry, keys);
		const listed = settings.images[entry.id] ?? [];
		const chosen = choose_image(listed, results[entry.id] ?? {});
		let reason: string | undefined;

		if (!provider_allowed(entry, settings)) {
			if (key) reason = 'not in Sandbox providers (F2)';
		} else if (entry.key && !key)
			reason = `no key: /sandbox key ${entry.id}`;
		else if (entry.image_required && !listed.length)
			reason = `no ${entry.image}: Sandbox images (F2)`;
		else if (chosen.reason) reason = chosen.reason;
		else if (!entry.networks.includes(kind))
			reason = `cannot keep the Sandbox network setting (${kind})`;
		else if (sites_reason(entry, settings.network))
			reason = `cannot keep Sandbox sites (F2): ${sites_reason(entry, settings.network)}`;
		else
			plan.ready.push({
				entry,
				options: {
					key,
					image: chosen.image,
					size: entry.sizes ? settings.size : undefined,
					network: settings.network,
					longest_life_ms: settings.longest_life_ms,
				},
				image_contents: chosen.contents,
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
	session?: string,
): Promise<BuiltProvider[]> {
	return Promise.all(
		ready.map(async ({ entry, options }) => {
			const create = await entry.load();

			return {
				entry,
				provider: managed(
					create({ folder, ...options, session }),
					limits,
				),
			};
		}),
	);
}

/** Every provider with a stored key, plus explicitly enabled keyless providers. */
export async function cleanup_providers(
	keys: SandboxKeys,
	folder: string,
	entries: readonly ProviderEntry[],
	settings?: SandboxSettings,
): Promise<(BuiltProvider | SkippedProvider)[]> {
	const enabled = entries.filter((entry) =>
		entry.key
			? provider_key(entry, keys)
			: settings && provider_allowed(entry, settings),
	);

	return Promise.all(
		enabled.map(async (entry) => {
			try {
				const create = await entry.load();

				return {
					entry,
					provider: create({
						folder,
						key: provider_key(entry, keys),
					}),
				};
			} catch (cause) {
				// One broken extension must not prevent another provider's clean-up.
				return {
					entry,
					reason:
						cause instanceof Error ? cause.message : String(cause),
				};
			}
		}),
	);
}
