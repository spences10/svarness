import type {
	ChangeReport,
	DiagnosticCounts,
	DiagnosticSections,
} from './change-report.js';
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
import type { ExtensionMessagingProvider } from './peer-mail.js';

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
	update?(change: (text: string) => string): void;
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
	run(args: string, ctx: ExtensionContext): ExtensionAnswer<string>;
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

export type ExtensionReplayRequest = {
	action: 'inspect' | 'capture' | 'verify' | 'preview' | 'run';
	case_name?: string | null;
	turn?: number | null;
	check?: string[] | null;
	model_query?: string | null;
	models?: string[] | null;
	strategy?: string | null;
	skill?: string | null;
	attempts?: number | null;
	optimize?: boolean | null;
	cheaper?: string | null;
	save_best?: string | null;
	checkpoint?: string | null;
	record_checkpoints?: string | null;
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

export type ExtensionToolResult = {
	text: string;
	is_error?: boolean;
	shown?: string;
	images?: readonly { data: string; mime: string }[];
};

export type ExtensionTool = {
	name: string;
	label?: string;
	expandable?: boolean;
	description: string;
	parameters: ExtensionJsonObject;
	codemode?: 'also' | 'only';
	inherit?: boolean;
	group?: { name: string; summary: string };
	run(
		args: ExtensionJsonObject,
		signal: AbortSignal,
		call_id?: string,
	): Promise<ExtensionToolResult>;
};

type ExtensionSyntaxToken =
	| 'keyword'
	| 'string'
	| 'number'
	| 'comment'
	| 'function'
	| 'type'
	| 'punctuation'
	| 'operator'
	| 'variable';

export type ExtensionTheme = {
	name: string;
	base?: string;
	background?: string;
	surface?: string;
	text?: string;
	muted?: string;
	accent?: string;
	border?: string;
	success?: string;
	warning?: string;
	danger?: string;
	user?: string;
	syntax?: Partial<Record<ExtensionSyntaxToken, string>>;
	styles?: Partial<
		Record<ExtensionSyntaxToken, { bold?: boolean; italic?: boolean }>
	>;
	typography?: {
		family?: string;
		ligatures?: boolean;
		weight?: number;
	};
	markup?: Partial<
		Record<'link' | 'list' | 'quote' | 'code', string>
	>;
};

export type HarnessApi = {
	/** Providers supply their own grouped preferences instead of built-in controls. */
	readonly settings_groups?: true;
	readonly interactive: boolean;
	readonly cwd: string;
	readonly config_dir: string;
	readonly events: {
		on(
			topic: string,
			handler: (data: ExtensionJson) => void | Promise<void>,
		): () => void;
		emit(topic: string, data: ExtensionJson): void;
	};
	ui(signal: AbortSignal): ExtensionContext['ui'];
	on(
		event: 'ready',
		handler: (ctx: ExtensionContext) => void | Promise<void>,
	): void;
	on(
		event: 'session_start',
		handler: ExtensionSessionHandler<ExtensionSessionStart>,
	): void;
	on(
		event: 'session_end',
		handler: ExtensionSessionHandler<ExtensionSessionEnd>,
	): void;
	on(event: 'blur', handler: () => void): void;
	trusted(): boolean;
	request_trust(why: string): void;
	notify(text: string): void;
	on(
		event: 'project_trust',
		handler: (trusted: boolean) => void,
	): void;
	on(event: 'key', handler: ExtensionKeyHandler): void;
	on(event: 'tool_call', handler: ToolCallHandler): void;
	on(event: 'tool_result', handler: ToolResultHandler): void;
	on(event: 'files_changed', handler: FilesChangedHandler): void;
	on_dispose(handler: () => void): void;
	register_redactions(read: () => readonly string[]): () => void;
	register_command(command: ExtensionSlashCommand): void;
	register_messaging(provider: ExtensionMessagingProvider): void;
	readonly replay?: ExtensionReplay;
	register_agents(
		create: (
			support: ExtensionAgentSupport,
		) => ExtensionAgentProvider,
	): void;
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
	register_sandbox_provider(entry: ExtensionSandboxProvider): void;
	sandbox_providers(): readonly ExtensionSandboxProvider[];
	register_sandbox_manager(
		create: (host: SandboxHost) => SandboxManager,
	): void;
	register_theme(theme: ExtensionTheme): void;
	register_skills(path: string): void;
	helpers: {
		form: ExtensionForm;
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
		redact(text: string): string;
		destructive(
			command: string,
			cwd: string,
		): Promise<string | undefined>;
	};
};
