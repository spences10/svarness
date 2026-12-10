// The sandbox settings (F2), from the text the settings store keeps to
// what building a provider takes.
import type { SandboxSize } from '../providers/index.ts';
import {
	probe_schedules,
	type ProbeSchedule,
} from '../probe/results.ts';
import type { SandboxNetwork } from '../types.ts';

/**
 * Provider id to its images or snapshot names, in the order listed:
 * the first that is usable is the one a sandbox starts from.
 */
export type SandboxImages = Record<string, string[]>;

export type SandboxSettings = {
	/** Provider ids, or `keyed`: every provider with a stored key. */
	providers: readonly string[] | 'keyed';
	images: Readonly<SandboxImages>;
	size: SandboxSize;
	network: SandboxNetwork;
	/** Most sandboxes open at once, across providers. Infinity: no cap of its own. */
	limit: number;
	/** When to probe the images for what they have. */
	probe: ProbeSchedule;
	/** A sandbox is stopped this long after it opens. Absent: the provider's own stop. */
	longest_life_ms?: number;
	/** Whether the user's skills and instruction files outside the repository are copied in. */
	user_files: boolean;
};

/** The settings as stored: what the panel's fields hold. */
export type SandboxSettingsText = {
	providers: string;
	images: string;
	size: string;
	network: string;
	sites: string;
	/** A count, or `off`. */
	limit: string;
	/** Hours, or `provider`. */
	life: string;
	/** `off`, `change`, `daily` or `weekly`. */
	probe: string;
	/** `on` or `off`; absent is off. */
	user_files?: string;
};

const sizes: readonly SandboxSize[] = ['default', '1', '2', '4', '8'];
const hour_ms = 60 * 60 * 1000;

const split_list = (text: string) =>
	text
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);

/**
 * `daytona=my-snapshot, docker-cloud=node:22` as a record. A provider
 * named again adds an image after its earlier ones:
 * `docker-cloud=node:22, docker-cloud=node:20`. Throws on an entry
 * without a provider id.
 */
export function parse_sandbox_images(text: string): SandboxImages {
	const images = new Map<string, string[]>();

	for (const [provider, name] of split_list(text).map(image_entry))
		images.set(provider, [...(images.get(provider) ?? []), name]);

	return Object.fromEntries(images);
}

function image_entry(part: string) {
	const at = part.indexOf('=');
	const name = part.slice(at + 1).trim();

	if (at < 1 || !name)
		throw new Error(
			`"${part}" is not provider=image, e.g. daytona=my-snapshot.`,
		);

	return [part.slice(0, at).trim(), name] as const;
}

export function parse_network(
	choice: string,
	sites: string,
): SandboxNetwork {
	if (choice === 'none') return 'none';

	return choice === 'allow' ? { allow: split_list(sites) } : 'open';
}

/** Unknown or unparsable values fall back to the defaults. */
export function parse_sandbox_settings(
	text: SandboxSettingsText,
): SandboxSettings {
	const named = split_list(text.providers);

	let images: SandboxImages;

	try {
		images = parse_sandbox_images(text.images);
	} catch {
		images = {};
	}

	return {
		providers: named.length ? named : 'keyed',
		images,
		size: sizes.find((s) => s === text.size) ?? 'default',
		network: parse_network(text.network, text.sites),
		limit: Number(text.limit) || Infinity,
		probe: probe_schedules.find((p) => p === text.probe) ?? 'change',
		longest_life_ms: Number(text.life) * hour_ms || undefined,
		user_files: text.user_files === 'on',
	};
}
