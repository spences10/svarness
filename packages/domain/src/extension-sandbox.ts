import type { AgentWorkspace } from './extension-agents.js';

export type SandboxNetwork =
	| 'open'
	| 'none'
	| { allow: readonly string[] };

export type ShellResult = {
	stdout: string;
	stderr: string;
	exit_code: number | null;
	timed_out: boolean;
};

export type ShellOptions = {
	signal?: AbortSignal;
	timeout_ms?: number;
	on_output?: (text: string) => void;
};

export type Sandbox = {
	readonly name: string;
	readonly root: string;
	shell(
		command: string,
		options?: ShellOptions,
	): Promise<ShellResult>;
	read_file(
		path: string,
		max_bytes: number,
		signal?: AbortSignal,
	): Promise<{ path: string; content: Uint8Array }>;
	upload?(
		path: string,
		content: Uint8Array,
		signal?: AbortSignal,
	): Promise<void>;
	download?(path: string, signal?: AbortSignal): Promise<Uint8Array>;
	stop(): Promise<void>;
	destroy(): Promise<void>;
};

export type SandboxPlace = {
	repo: string;
	root: string;
	user_folder: string;
	copied?: ReadonlySet<string>;
};

export type SandboxCopy = {
	from: string;
	to: string;
	main: string;
	label: string;
	skill?: boolean;
};

export type SandboxUserFiles = (
	place: SandboxPlace,
) => readonly SandboxCopy[];

export type SandboxSettingsText = {
	providers: string;
	images: string;
	size: string;
	network: string;
	sites: string;
	limit: string;
	life: string;
	probe: string;
};

export type SandboxRemote = Pick<
	Sandbox,
	'root' | 'read_file' | 'shell'
> & {
	script(
		script: string,
		args: readonly string[],
		options?: ShellOptions,
	): Promise<ShellResult>;
	file_script(
		script: string,
		args: readonly string[],
		signal: AbortSignal,
		problems?: ReadonlyMap<number, string>,
	): Promise<string>;
	write_file(
		path: string,
		data: Uint8Array,
		signal?: AbortSignal,
	): Promise<void>;
};

export type SandboxWorkspace = AgentWorkspace & {
	remote: SandboxRemote;
	place: SandboxPlace;
	intro: string;
	notes: readonly string[];
};

export type SandboxManager = {
	workspaces: {
		providers(): readonly string[];
		text(): string;
		open(
			provider: string,
			name: string,
			files?: SandboxUserFiles,
		): Promise<SandboxWorkspace>;
	};
	time_of(agent: string): number | undefined;
	/** Whether the host should supply its user-file plan when opening a workspace. */
	user_files?(): boolean;
	validate_images?(value: string): void;
	probe?(): void;
	report?(): readonly string[];
};

export type SandboxHost = {
	session(): string | undefined;
	settings(): SandboxSettingsText | undefined;
	prompt(): boolean;
	live(): ReadonlySet<string>;
	changed(): void;
};

export type SandboxProvider = {
	readonly id: string;
	open(name: string, signal?: AbortSignal): Promise<Sandbox>;
	list(): Promise<{ name: string; session?: string }[]>;
	exists(name: string): Promise<boolean>;
	remove(name: string): Promise<void>;
};

export type SandboxSize = 'default' | '1' | '2' | '4' | '8';

export type ProviderOptions = {
	folder: string;
	session?: string;
	key?: string;
	image?: string;
	size?: SandboxSize;
	network?: SandboxNetwork;
	longest_life_ms?: number;
};

export type NetworkKind = 'open' | 'none' | 'allow';

export type ProviderEntry = {
	readonly id: string;
	readonly label: string;
	readonly needs: string;
	readonly key?: {
		readonly format: string;
		check?(key: string): string | undefined;
	};
	readonly image: string;
	readonly image_required: boolean;
	readonly networks: readonly NetworkKind[];
	check_sites(sites: readonly string[]): string | undefined;
	readonly sites_note?: string;
	readonly sizes: boolean;
	load(): Promise<(options: ProviderOptions) => SandboxProvider>;
};

export type ExtensionSandboxProvider = Omit<ProviderEntry, 'key'> & {
	readonly key?: never;
};
