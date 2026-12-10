// Every sandbox provider. Adding one is a folder under providers/ and an
// entry here. Each loads its module only when it is used, so a provider's
// code is not loaded for anyone who does not pick it.
import {
	check_docker_sites,
	docker_sites_note,
} from './docker-cloud/sites.ts';
import type { SandboxNetwork, SandboxProvider } from '../types.ts';

/** CPUs, with 2 GiB of memory each; `default` is the provider's own. */
export type SandboxSize = 'default' | '1' | '2' | '4' | '8';

/** What svarness gives every provider, from its key and the settings. */
export type ProviderOptions = {
	/** A folder on this machine the provider may keep state in. */
	folder: string;
	/** The coordinator session to label newly created agent sandboxes with. */
	session?: string;
	/** The provider's key. Never logged, shown or sent into a sandbox. */
	key?: string;
	/**
	 * The image or snapshot a sandbox starts from. A provider with
	 * `image_required` is only built with one, from Sandbox images
	 * (F2); a provider with a default of its own may go without.
	 */
	image?: string;
	/** Only for an entry with `sizes`. */
	size?: SandboxSize;
	/** Only kinds the entry lists in `networks`. */
	network?: SandboxNetwork;
	/** For a provider that can stop a sandbox at an age by itself. */
	longest_life_ms?: number;
};

/** The network kinds of `SandboxNetwork`; `allow` is a list of sites. */
export type NetworkKind = 'open' | 'none' | 'allow';

export type ProviderEntry = {
	readonly id: string;
	readonly label: string;
	/** What the user needs before it works. */
	readonly needs: string;
	/**
	 * The key `/sandbox key` asks for, and a check of its shape that
	 * returns what is wrong. Absent: it needs none, and is only used when
	 * the Sandbox providers setting names it.
	 */
	readonly key?: {
		readonly format: string;
		check?(key: string): string | undefined;
	};
	/** What the provider calls the image setting, e.g. `snapshot`. */
	readonly image: string;
	/**
	 * Whether it can open a sandbox with no image of its own: true when
	 * the provider has no default, so Sandbox images (F2) must name one
	 * before it is offered.
	 */
	readonly image_required: boolean;
	/** The network settings it can keep. */
	readonly networks: readonly NetworkKind[];
	/**
	 * Why it cannot keep this Sandbox sites list; undefined when it can.
	 * The plan skips a provider that cannot, before any sandbox opens.
	 */
	check_sites(sites: readonly string[]): string | undefined;
	/** What the model is told about its sites, e.g. that each is exact. */
	readonly sites_note?: string;
	/** Whether it takes the Sandbox size setting. */
	readonly sizes: boolean;
	load(): Promise<(options: ProviderOptions) => SandboxProvider>;
};

export const sandbox_providers: readonly ProviderEntry[] = [
	{
		id: 'docker-cloud',
		label: 'Docker Cloud Sandboxes',
		needs:
			'A Docker Agentic Platform subscription and a key: <Docker ID>:<access token> with Cloud Sandboxes access.',
		key: {
			format:
				'<Docker ID>:<access token>, the token made with Cloud Sandboxes access',
			check: (key) =>
				/^[^:]+:.+$/.test(key)
					? undefined
					: 'A Docker Cloud key is <Docker ID>:<access token>.',
		},
		image: 'image',
		image_required: true,
		networks: ['open', 'none', 'allow'],
		check_sites: check_docker_sites,
		sites_note: docker_sites_note,
		sizes: true,
		load: async () =>
			(await import('./docker-cloud/index.ts'))
				.create_docker_cloud_provider,
	},
	{
		id: 'daytona',
		label: 'Daytona',
		needs:
			'A Daytona API key; usage is billed by Daytona per second.',
		key: { format: 'API key from app.daytona.io' },
		image: 'snapshot',
		image_required: false,
		networks: ['open', 'none', 'allow'],
		// Daytona's own list format; nothing is checked before create.
		check_sites: () => undefined,
		sizes: false,
		load: async () =>
			(await import('./daytona/index.ts')).create_daytona_provider,
	},
];

/** The provider with this id, or undefined. */
export const find_provider = (id: string) =>
	sandbox_providers.find((entry) => entry.id === id);
