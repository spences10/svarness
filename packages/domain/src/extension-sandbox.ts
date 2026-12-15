// What a sandbox provider gives svarness, ported from werker's
// `SandboxAdapter` (../werkerai/packages/connections/src/sandbox/types.ts,
// MIT). Only an agent's tools and its repository move into the sandbox;
// the model loop and every key stay in svarness.

/**
 * Who a sandbox may reach: the provider's default, nothing, or only
 * these domains (e.g. `*.npmjs.org`).
 */
export type SandboxNetwork =
	| 'open'
	| 'none'
	| { allow: readonly string[] };

/** How a shell command ended. */
export type ShellResult = {
	stdout: string;
	stderr: string;
	/** null when a signal or the timeout ended it. */
	exit_code: number | null;
	timed_out: boolean;
};

export type ShellOptions = {
	/** Aborting stops the command, or stops waiting for it. */
	signal?: AbortSignal;
	/** Absent: no limit. */
	timeout_ms?: number;
	/**
	 * Output as it arrives, stdout and stderr together. A provider that
	 * cannot stream calls it once at the end, or not at all.
	 */
	on_output?: (text: string) => void;
};

/** One agent's sandbox. */
export type Sandbox = {
	readonly name: string;
	/**
	 * The absolute real path of the repository's folder in the sandbox.
	 * Commands run here; the file tools reach nothing outside it.
	 */
	readonly root: string;
	/** Runs `command` with `sh -c` in `root`, with no stdin. */
	shell(
		command: string,
		options?: ShellOptions,
	): Promise<ShellResult>;
	/**
	 * Reads a regular file under `root` (a relative path is taken from
	 * `root`), symlinks resolved, up to `max_bytes`. Throws a message a
	 * model can act on when it is missing, outside `root`, not a file or
	 * too large.
	 */
	read_file(
		path: string,
		max_bytes: number,
		signal?: AbortSignal,
	): Promise<{ path: string; content: Uint8Array }>;
	/**
	 * Writes bytes to an absolute path, its folder already made. The
	 * transfer helpers use it for large files and fall back to shell
	 * commands without it.
	 */
	upload?(
		path: string,
		content: Uint8Array,
		signal?: AbortSignal,
	): Promise<void>;
	/** Reads a whole file at an absolute path. Absent: shell commands. */
	download?(path: string, signal?: AbortSignal): Promise<Uint8Array>;
	/** Stops it without deleting it: its files stay. */
	stop(): Promise<void>;
	/** Deletes it and its files. */
	destroy(): Promise<void>;
};

/** Where sandboxes come from: one per provider (Docker, Daytona...). */
export type SandboxProvider = {
	readonly id: string;
	/** Creates the sandbox `name`, or starts and returns it if it exists. */
	open(name: string, signal?: AbortSignal): Promise<Sandbox>;
	/** svarness's sandboxes at this provider, for clean-up. */
	list(): Promise<{ name: string; session?: string }[]>;
	/**
	 * Whether the sandbox `name` exists now. A provider whose `list` can
	 * lag behind a create or delete answers from the sandbox itself.
	 */
	exists(name: string): Promise<boolean>;
	/** Deletes a sandbox by name; nothing when it is already gone. */
	remove(name: string): Promise<void>;
};

/** CPUs, with 2 GiB of memory each; `default` is the provider's own. */
export type SandboxSize = 'default' | '1' | '2' | '4' | '8';

/** What svarness gives every provider, from its key and the settings. */
export type ProviderOptions = {
	/** A folder on this machine the provider may keep state in. */
	folder: string;
	/** The coordinator session to label newly created agent sandboxes with. */
	session?: string;
	/** Only for built-in providers. Never logged, shown or sent into a sandbox. */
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
	/** Whether Sandbox images must name an image before the provider is offered. */
	readonly image_required: boolean;
	/** The network settings it can keep. */
	readonly networks: readonly NetworkKind[];
	/** Why it cannot keep this Sandbox sites list; undefined when it can. */
	check_sites(sites: readonly string[]): string | undefined;
	/** What the model is told about its sites, e.g. that each is exact. */
	readonly sites_note?: string;
	/** Whether it takes the Sandbox size setting. */
	readonly sizes: boolean;
	load(): Promise<(options: ProviderOptions) => SandboxProvider>;
};

/** Extension providers are keyless and must be selected by id in Sandbox providers. */
export type ExtensionSandboxProvider = Omit<ProviderEntry, 'key'> & {
	readonly key?: never;
};
