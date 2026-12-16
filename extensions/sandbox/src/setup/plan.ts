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

export type ReadyProvider = {
	entry: ProviderEntry;
	options: Omit<ProviderOptions, 'folder'>;
	image_contents?: string;
};

export type SkippedProvider = {
	entry: ProviderEntry;
	reason: string;
};

export type SandboxPlan = {
	ready: ReadyProvider[];
	skipped: SkippedProvider[];
	unknown: string[];
};

const network_kind = (network: SandboxNetwork): NetworkKind =>
	network === 'open' || network === 'none' ? network : 'allow';

const sites_reason = (
	entry: ProviderEntry,
	network: SandboxNetwork,
) =>
	network === 'open' || network === 'none'
		? undefined
		: entry.check_sites(network.allow);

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
	reason?: string;
};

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
				return {
					entry,
					reason:
						cause instanceof Error ? cause.message : String(cause),
				};
			}
		}),
	);
}
