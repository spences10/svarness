import type {
	CommandOutcome,
	CommandRecord,
	CommandRequest,
	CommandRun,
} from './command-contracts.ts';
import type { CommandReport } from './command-report.ts';
import type {
	Compaction,
	CompactionPlan,
	CompactionPlanInput,
	SummarizeInput,
} from './compaction.ts';
import type { ContextBreakdown } from './context-meter.ts';
import type { ExtraTool, JsonObject } from './extra-tools.ts';
import type { RequestUsage } from './usage.ts';
import type { TraceSubcall } from './workspace-contracts.ts';

export type ConversationPhase =
	| 'idle'
	| 'replying'
	| 'shell'
	| 'checking'
	| 'reverting'
	| 'compacting';

export type ToolContext = {
	messages: unknown[];
	text_end: number;
	marker_text?: string;
};

export type CheckResult = {
	command: string;
	exitCode: number | null;
	output: string;
};

export type ChangeStatus =
	| 'applying'
	| 'applied'
	| 'stale'
	| 'failed'
	| 'reverted'
	| 'pending'
	| 'declined'
	| 'blocked';

export type FileChange = {
	path: string;
	before: string | null;
	after: string;
	status: ChangeStatus;
	error?: string;
	omitted?: boolean;
};

export type RequestRecord = RequestUsage & {
	provider?: string;
	model?: string;
	response_model?: string;
	started_at: number;
	ended_at: number;
	stop_reason?: string;
	error?: string;
	context_window?: number;
};

export type ToolRecord = {
	call_id: string;
	name: string;
	started_at: number;
	ended_at: number;
	is_error: boolean;
	result_bytes: number;
};

export type ToolDisplay = Pick<ExtraTool, 'label' | 'expandable'> &
	Pick<CommandRun, 'exit_code'>;

export type ToolDetail = ToolDisplay & {
	arguments: string;
	script?: string;
	output: string;
};

export type Telemetry = {
	requests: RequestRecord[];
	tools: ToolRecord[];
	commands?: CommandRecord[];
};

export type WidgetStatus = 'ok' | 'error' | 'running';

export type WidgetValue = {
	text: string;
	data?: unknown;
	status: WidgetStatus;
};

export type WidgetArgSpec = {
	type: 'string';
	required?: boolean;
	description: string;
};

export type WidgetSource = {
	name: string;
	description: string;
	args: Record<string, WidgetArgSpec>;
	start(
		args: Record<string, string>,
		emit: (value: WidgetValue) => void,
		signal: AbortSignal,
	): void | Promise<void>;
};

export type WidgetSourceInfo = Pick<
	WidgetSource,
	'name' | 'description' | 'args'
>;

export type WidgetRecord = {
	id: number;
	source: string;
	args: Record<string, string>;
	value: WidgetValue;
	updated_at: number;
	live?: boolean;
	pinned?: boolean;
};

export type PinnedWidget = {
	source: string;
	args: Record<string, string>;
	reply_id?: number;
};

export type ViewRecord = {
	name: string;
	template: string;
	data: unknown;
	error?: string;
};

export type ImageAttachment = {
	name: string;
	mime: string;
	data: string;
	bytes: number;
	omitted?: boolean;
};

export const thinking_values = [
	'off',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max',
] as const;

export type Thinking = {
	text: string;
	started_at: number;
	ms?: number;
};

export type DeliverySource = { team: boolean } | { peer: true };

export type ChatMessage = {
	role: 'user' | 'assistant';
	text: string;
	display_text?: string;
	skill?: { name: string; prompt: string };
	images?: ImageAttachment[];
	delivery?: (DeliverySource & {
		length: number;
		commands: number;
	})[];
	changes?: FileChange[];
	check?: CheckResult;
	widgets?: WidgetRecord[];
	views?: ViewRecord[];
	commands?: CommandRun[];
	reads?: { at: number; path: string; failed: boolean }[];
	tool_context?: ToolContext;
	saved_request?: RequestRecord & { breakdown?: ContextBreakdown };
	thinking?: Thinking;
	telemetry?: Telemetry;
	compaction?: Compaction;
};

export type TextEdit = { old_text: string; new_text: string };

export type ChangeRequest =
	| { path: string; contents: string }
	| ({ path: string } & TextEdit)
	| { path: string; edits: readonly TextEdit[] };

export type WorkspaceWriter = {
	resolve(
		path: string,
		signal: AbortSignal,
	): Promise<{ path: string }>;
	snapshot(path: string, signal: AbortSignal): Promise<string | null>;
	write(
		path: string,
		before: string | null,
		after: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
	remove(
		path: string,
		expected: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
};

export type ContextStore = {
	capture(input: { tool: string; summary: string; text: string }): {
		id: string;
		bytes: number;
		lines: number;
		chunks: number;
	};
	search(
		query: string,
		limit?: number,
	): {
		id: string;
		ordinal: number;
		title: string;
		snippet: string;
	}[];
	get(
		id: string,
		from?: number,
		to?: number,
	): { ordinal: number; title: string; content: string }[];
};

export type ReplyEvent =
	| { type: 'text'; delta: string }
	| { type: 'thinking'; delta: string }
	| {
			type: 'tool_start';
			call_id: string;
			name: string;
			parent_call_id?: string;
	  }
	| { type: 'skill'; name: string }
	| { type: 'read'; path: string; failed: boolean }
	| ({ type: 'tool_end' } & ToolRecord & { detail?: ToolDetail })
	| ({ type: 'request' } & RequestRecord);

export type AudioTarget = { provider?: string; model?: string };

export type TurnAudio = { provider: string; base64(): string };

export type ReplyInput = {
	redirected?: boolean;
	audio?: TurnAudio;
	on_prompt?: (prompt: string) => void;
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	on_event: (event: ReplyEvent) => void;
	on_round?: (round: readonly unknown[]) => void;
	on_change?: (
		request: ChangeRequest,
		signal?: AbortSignal,
	) => Promise<string>;
	on_command?: (
		request: CommandRequest,
		signal?: AbortSignal,
	) => Promise<CommandOutcome>;
	context?: ContextStore;
	widgets?: WidgetPort;
	views?: ViewPort;
	recall?: RecallPort;
	extra_tools?: readonly ExtraTool[];
	hooks?: ToolHooks;
	trace_script?: (parent_call_id: string) => TraceSubcall;
	steer?: () => readonly SteerMessage[];
};

export type ExtensionResult =
	| {
			kind: 'message';
			text: string | CommandReport;
			after?: () => void;
	  }
	| { kind: 'done'; after?: () => void };

export type HookedCall = {
	name: string;
	input: JsonObject;
};

export type ToolHooks = {
	before?(
		call: HookedCall,
		signal: AbortSignal,
	): Promise<string | undefined>;
	after?(
		call: HookedCall,
		result: { text: string; is_error: boolean },
		signal: AbortSignal,
	): Promise<string | undefined>;
};

export type SteerMessage = {
	text: string;
	images?: readonly ImageAttachment[];
};

export type RecallHit = {
	session_id: string;
	title: string;
	updated: number;
	turn: number;
	role: 'user' | 'assistant';
	excerpt: string;
	agent?: string;
};

export type RecallPort = {
	search(query: string, limit: number): readonly RecallHit[];
};

export type ViewPort = {
	create(
		name: string,
		template: string,
		script: string,
	): Promise<string>;
};

export type ViewRunner = {
	run(script: string, signal: AbortSignal): Promise<unknown>;
};

export type WidgetPort = {
	sources: WidgetSourceInfo[];
	watch(
		source: string,
		args: Record<string, string>,
	): Promise<string>;
	read(id: number): string;
	pin(id: number): string;
	unwatch(id: number): string;
};

export type SuggestInput = {
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	record?: SideRecorder;
};

export type SideKind = 'suggestion' | 'naming' | 'compaction';

export type SideRequest = RequestRecord & { kind: SideKind };

export type SideRecorder = (record: RequestRecord) => void;

export type NameInput = {
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	record?: SideRecorder;
};

export type TurnOutcome =
	| {
			type: 'check';
			command: string;
			status: 'passed' | 'failed' | 'aborted';
			exit_code: number | null;
			started_at: number;
			ended_at: number;
			output: string;
	  }
	| {
			type: 'revert';
			kind: 'undo' | 'rewind';
			files: boolean;
			reverted: number;
			stale: number;
			failed: number;
	  };

export type ChatModel = {
	prepare_audio?(wav: Uint8Array, target: AudioTarget): TurnAudio;
	reply(input: ReplyInput): Promise<void>;
	outcome?(turn_ordinal: number, outcome: TurnOutcome): void;
	suggest?(input: SuggestInput): Promise<string | undefined>;
	name?(input: NameInput): Promise<string | undefined>;
	breakdown?(
		messages: readonly ChatMessage[],
	): ContextBreakdown | undefined;
	plan_compaction?(
		input: CompactionPlanInput,
	): CompactionPlan | undefined;
	summarize?(
		input: SummarizeInput,
	): Promise<{ summary: string; tokens: number }>;
};
