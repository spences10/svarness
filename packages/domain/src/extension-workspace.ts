import type { CommandRunner } from './command-contracts.js';
import type { WorkspaceHandle } from './extension-conversations.js';
import type {
	ViewRunner,
	WorkspaceTools,
	WorkspaceWriter,
} from './workspace-contracts.js';

export type WorkspacePlace = {
	repo: string;
	root: string;
	user_folder: string;
	copied?: ReadonlySet<string>;
};

export type WorkspaceCopy = {
	from: string;
	to: string;
	main: string;
	label: string;
	skill?: boolean;
};

export type WorkspaceUserFiles = (
	place: WorkspacePlace,
) => readonly WorkspaceCopy[];

/** The host resolves paths, pages reads and connects codemode and views. */
export type WorkspaceAdapter = {
	place: WorkspacePlace;
	home(signal: AbortSignal): Promise<string>;
	/** File operations receive absolute paths. Use filesystem error codes (e.g. ENOENT). */
	read(path: string, signal: AbortSignal): Promise<Uint8Array>;
	header?(
		path: string,
		bytes: number,
		signal: AbortSignal,
	): Promise<Uint8Array>;
	list(path: string, signal: AbortSignal): Promise<string[]>;
	/** Return the resolved destination, or undefined for an invalid file path. */
	resolve(
		path: string,
		signal: AbortSignal,
	): Promise<string | undefined>;
	write(
		path: string,
		before: string | null,
		after: Uint8Array,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
	remove: WorkspaceWriter['remove'];
	run(
		command: string,
		options: Parameters<CommandRunner['run']>[1],
	): Promise<{
		output: string;
		exit_code: number | null;
		timed_out: boolean;
	}>;
};

export type WorkspaceOperations = {
	place: WorkspacePlace;
	tools: WorkspaceTools;
	writer: WorkspaceWriter;
	shell: CommandRunner;
	views: ViewRunner;
};

export type ProvidedWorkspace = WorkspaceHandle & {
	ports: WorkspaceOperations;
	notes?: readonly string[];
	intro?: string;
};

export type WorkspaceManager = {
	providers(): readonly string[];
	text(): string;
	open(
		provider: string,
		name: string,
		files?: WorkspaceUserFiles,
	): Promise<ProvidedWorkspace>;
};
