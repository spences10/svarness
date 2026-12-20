import type {
	ChangeReport,
	DiagnosticCounts,
	DiagnosticSections,
} from './change-report.js';
import type { CommandReport } from './command-report.js';
import type {
	ExtensionAgentProvider,
	ExtensionAgentSupport,
} from './extension-agents.js';
import type {
	ExtensionSandboxProvider,
	SandboxHost,
	SandboxManager,
} from './extension-sandbox.js';
import type {
	ExtensionSession,
	ExtensionSessionEnd,
	ExtensionSessionHandler,
	ExtensionSessionStart,
} from './extension-session.js';
import type {
	ExtensionInput,
	ExtensionSetting,
	ExtensionSettingsGroup,
} from './extension-settings.js';
import type { ExtensionView } from './extension-view.js';
import type { ExtensionTool } from './extra-tools.js';
import type { ExtensionMessagingProvider } from './peer-mail.js';
import type {
	ExtensionReplayRequest,
	replay_actions,
} from './replay.js';
import type { ExtensionTheme } from './theme.js';

export type * from './command-report.js';

export type { ExtensionReplayRequest, ExtensionTheme };

export type * from './change-report.js';

export type * from './extension-agents.js';

export type {
	AgentStatus,
	Mail,
	MailKind,
	MailOutcome,
} from './agents.js';

export type * from './peer-mail.js';

export type * from './extension-sandbox.js';

export type * from './extension-session.js';

export type * from './extension-settings.js';

export type * from './extension-view.js';

export type {
	ExtensionCheckedTool,
	ExtensionTool,
	ExtensionToolArguments,
	ExtensionToolResult,
} from './extra-tools.js';

export type ExtensionJson =
	| string
	| number
	| boolean
	| null
	| readonly ExtensionJson[]
	| ExtensionJsonObject;

export type ExtensionJsonObject = {
	readonly [key: string]: ExtensionJson;
};

export type ExtensionToolCall = {
	name: string;
	input: ExtensionJsonObject;
};

export type ExtensionQuestion = {
	title?: string;
	question: string;
	options?: readonly { label: string; description?: string }[];
	multi_select?: boolean;
	free_text?: boolean;
};

export type ExtensionSelection = {
	picked: readonly string[];
	text?: string;
};

export type ExtensionForm = {
	readonly max_options: number;
	readonly max_questions: number;
	parse(
		input: ExtensionJson,
	):
		| { questions: readonly ExtensionQuestion[] }
		| { problem: string };
	selection(answer: ExtensionSelection): {
		text?: string;
		label: string;
	};
};

export type PrivateRedactions = readonly (readonly string[])[];

export type ExtensionPrivateFile = {
	readonly path: string;
	read(): string;
	write(text: string): void;
	/** Read and atomically replace the current document under one writer lock. */
	update(change: (text: string) => string): void;
};

export type ExtensionStorage = {
	get(key: string): ExtensionJson | undefined;
	set(key: string, value: ExtensionJson): void;
	delete(key: string): void;
};

export type ExtensionSecrets = {
	get(name: string): Promise<string | undefined>;
	set(name: string, value: string): Promise<void>;
	delete(name: string): Promise<void>;
};

export type ExtensionFeedRow = {
	id: string;
	label: string;
	detail: string;
};

export type ExtensionPrompt = {
	title: string;
	text?: string;
	detail?: string;
	footer?: string;
	error?: string;
} & (
	| {
			kind: 'pick';
			options: readonly {
				id: string;
				label: string;
				description?: string;
				/** Additional filter text that isn't displayed in the picker. */
				search?: string;
			}[];
			empty?: string;
	  }
	| {
			kind: 'input' | 'secret';
			value?: string;
			placeholder?: string;
			allow_empty?: boolean;
	  }
	| { kind: 'busy' }
	| {
			kind: 'feed';
			selectable?: boolean;
			empty?: string;
			subscribe(
				publish: (rows?: readonly ExtensionFeedRow[]) => void,
			): () => void;
	  }
);

export type ExtensionFeed = Extract<
	ExtensionPrompt,
	{ kind: 'feed' }
>;

export type ExtensionComposer = {
	text(): string;
	caret(): number;
	set(text: string, caret?: number): void;
	insert(text: string): void;
	meter(): { update(level: number): void; stop(): void } | undefined;
};

export type ExtensionKeyEvent = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift: boolean;
	kind: 'press' | 'repeat' | 'release';
};

export type ExtensionKeyHandler = (
	event: ExtensionKeyEvent,
	ctx: ExtensionContext,
) => boolean | void;

/** How to build the environment for one child process. */
export type ProcessEnvOptions = {
	/**
	 * 'inherit' copies the current environment. 'empty' starts with no variables.
	 * 'workspace' copies everything except GIT_DIR, GIT_COMMON_DIR, GIT_WORK_TREE
	 * and GIT_INDEX_FILE. Other variables, including credentials, are inherited.
	 */
	base: 'inherit' | 'workspace' | 'empty';
	/** Exact variable names to remove from the base, not patterns. */
	unset?: readonly string[];
	/** Applied last, even for names removed by the base or unset. */
	set?: Readonly<Record<string, string>>;
};

export type ExtensionContext = {
	readonly call_token?: object;
	cwd: string;
	signal: AbortSignal;
	readonly storage: ExtensionStorage;
	readonly secrets: ExtensionSecrets;
	readonly session?: ExtensionSession;
	readonly replay?: {
		turns(): { turn: number; preview: string }[];
		save_requested_case(): Promise<
			ExtensionCaptureResult | undefined
		>;
	};
	readonly composer?: ExtensionComposer;
	readonly audio?: {
		send(wav: Uint8Array, text?: string): Promise<void>;
	};
	set_status(text: string): void;
	after_command(callback: () => void): void;
	ui: {
		panel(
			prompt: ExtensionPrompt,
			signal?: AbortSignal,
		): Promise<string | undefined>;
		/**
		 * Queue a full-screen view without replacing the chat draft. Only
		 * available with a mounted terminal. Resolves when the view closes.
		 * Esc closes by default. The optional signal cancels a queued or
		 * open view, as do session changes and extension unload.
		 * @example
		 * await ctx.ui.view?.({
		 *   title: 'Preview',
		 *   render: ({ width }) => ({ type: 'text', content: width + ' columns' }),
		 * });
		 */
		view?: (
			view: ExtensionView,
			signal?: AbortSignal,
		) => Promise<void>;
		open_agents(name?: string): void;
		form(
			questions: readonly ExtensionQuestion[],
			options?: { queue?: boolean },
		): Promise<readonly ExtensionSelection[] | undefined>;
		confirm(question: string, detail?: string): Promise<boolean>;
		select(
			question: string,
			options: readonly string[],
		): Promise<string | undefined>;
		input(question: string): Promise<string | undefined>;
		secret(question: string): Promise<string | undefined>;
		notify(text: string): void;
	};
};

export type ExtensionAnswer<T> = T | void | Promise<T | void>;

export type ToolCallHandler = (
	call: ExtensionToolCall,
	ctx: ExtensionContext,
) => ExtensionAnswer<{ block: true; reason?: string }>;

export type ToolResultHandler = (
	result: ExtensionToolCall & { text: string; is_error: boolean },
	ctx: ExtensionContext,
) => ExtensionAnswer<{ text: string }>;

export type FilesChangedHandler = (
	changes: { files: readonly string[] },
	ctx: ExtensionContext,
) => ExtensionAnswer<string>;

export type ExtensionSlashCommand = {
	name: string;
	description: string;
	takes_args?: boolean;
	changes?: boolean;
	capture?: {
		action: string;
		/** Select original tokens after the action. Return undefined for no capture. */
		parse(
			tokens: readonly ExtensionCaptureToken[],
		): ExtensionCaptureIndices | undefined;
	};
	/** Return matches for the full argument prefix. Each id replaces that prefix. */
	get_argument_completions?(
		prefix: string,
		context?: {
			agent_rows(): readonly {
				readonly name: string;
				readonly status: string;
				readonly detail: string;
			}[];
		},
	): Extract<ExtensionPrompt, { kind: 'pick' }>['options'];
	run(
		args: string,
		ctx: ExtensionContext,
	): ExtensionAnswer<string | CommandReport>;
};

export type ExtensionCaptureToken = {
	readonly raw: string;
	readonly value: string;
};

export type ExtensionCaptureIndices = {
	name_index?: number;
	turn_index?: number;
	/** First check argument; includes all following tokens. */
	argv_index?: number;
};

export type ExtensionCaptureOptions = {
	name?: string;
	turn?: number;
	argv?: string[];
};

export type ExtensionCaptureResult = {
	name: string;
	dir: string;
	turn: number;
	commit: string;
	files: number;
	patch: boolean;
	commands: number;
	compacted: boolean;
	images: number;
	excluded: number;
	untracked: string[];
	outside: string[];
	check: boolean;
};

export type ExtensionWorkflowAdvice = {
	eval_advice?(case_name?: string): Promise<string>;
	model_history?(): string;
};

export type ExtensionWorkflowSources = ExtensionWorkflowAdvice & {
	readonly case_name_pattern: string;
};

export type ExtensionToolDescriptor = Readonly<
	Omit<ExtensionTool, 'run'>
> & {
	readonly run?: never;
};

export type ExtensionReplay = ExtensionWorkflowSources & {
	bind(binding: {
		tool: ExtensionToolDescriptor;
		advice: string;
		parse: (
			input: ExtensionJsonObject,
		) => ExtensionReplayRequest | { problem: string };
		shown?: (request: ExtensionReplayRequest) => string | undefined;
	}): ExtensionToolDescriptor;
};

/** Host events and the handler each one takes. `dispose` runs on unload. */
export type ExtensionEvents = {
	ready: (ctx: ExtensionContext) => void | Promise<void>;
	session_start: ExtensionSessionHandler<ExtensionSessionStart>;
	session_end: ExtensionSessionHandler<ExtensionSessionEnd>;
	blur: () => void;
	project_trust: (trusted: boolean) => void;
	key: ExtensionKeyHandler;
	tool_call: ToolCallHandler;
	tool_result: ToolResultHandler;
	files_changed: FilesChangedHandler;
	dispose: () => void;
};

/** Keys the host consumes. Any other key is read only by other extensions. */
export type ExtensionProvisions = {
	agents: (support: ExtensionAgentSupport) => ExtensionAgentProvider;
	messaging: ExtensionMessagingProvider;
	sandbox: (host: SandboxHost) => SandboxManager;
	'sandbox.provider': ExtensionSandboxProvider;
};

export type ExtensionProvision<K extends string> =
	K extends keyof ExtensionProvisions
		? ExtensionProvisions[K]
		: unknown;

export type HarnessApi = {
	readonly interactive: boolean;
	readonly cwd: string;
	readonly config_dir: string;
	/** This extension's stored secrets, the same ones `ctx.secrets` reads. */
	readonly secrets: ExtensionSecrets;
	readonly events: {
		on(
			topic: string,
			handler: (data: ExtensionJson) => void | Promise<void>,
		): () => void;
		emit(topic: string, data: ExtensionJson): void;
	};
	ui(signal: AbortSignal): ExtensionContext['ui'];
	on<E extends keyof ExtensionEvents>(
		event: E,
		handler: ExtensionEvents[E],
	): void;
	trusted(): boolean;
	request_trust(why: string): void;
	notify(text: string): void;
	/** Offer a value under a key during setup. */
	provide<K extends string>(
		key: K,
		value: ExtensionProvision<K>,
	): void;
	/** Values that loaded extensions offered under a key. */
	provided<K extends string>(
		key: K,
	): readonly ExtensionProvision<K>[];
	register_redactions(read: () => readonly string[]): () => void;
	register_command(command: ExtensionSlashCommand): void;
	readonly replay?: ExtensionReplay & {
		readonly actions: typeof replay_actions;
	};
	register_setting(setting: ExtensionInput<number>): () => number;
	register_setting(
		setting: ExtensionSetting | ExtensionInput<string>,
	): () => string;
	register_settings_group(group: ExtensionSettingsGroup): void;
	open_url(url: string): Promise<boolean>;
	register_tool(tool: ExtensionTool | ExtensionToolDescriptor): void;
	register_tools(tools: readonly ExtensionTool[]): void;
	register_tool_source(
		names: readonly string[],
		read: () => readonly ExtensionTool[],
	): void;
	register_theme(theme: ExtensionTheme): void;
	register_skills(path: string): void;
	helpers: {
		form: ExtensionForm;
		/**
		 * Build a fresh env for spawn or execFile. Does not run a command,
		 * change process.env, select a working directory or disable prompts.
		 * @example
		 * const env = api.helpers.process_env({ base: 'workspace', set: { LC_ALL: 'C' } });
		 * spawn('git', ['status'], { cwd: api.cwd, env });
		 */
		process_env(
			options: ProcessEnvOptions,
		): Record<string, string | undefined>;
		private_file(
			path: string,
			options?: { redact: PrivateRedactions },
		): ExtensionPrivateFile;
		fetch_no_idle_timeout(
			input: string | URL | Request,
			init?: RequestInit,
		): Promise<Response>;
		inside(path: string, root: string): boolean;
		git_identity(cwd: string): Promise<{
			name: string;
			email: string;
			args: readonly string[];
			note?: string;
		}>;
		change_report(report: ChangeReport): string;
		diagnostics_report(
			counts: DiagnosticCounts,
			sections: DiagnosticSections,
		): string;
		text(value: ExtensionJson | undefined): string;
		/** The message of a thrown value. */
		error_text(cause: unknown): string;
		/** Whether a thrown value is an Error with this `code`, such as ENOENT. */
		has_code(cause: unknown, code: string): boolean;
		redact(text: string): string;
		destructive(
			command: string,
			cwd: string,
		): Promise<string | undefined>;
	};
};
