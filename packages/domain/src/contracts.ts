// Ports and messages shared by the conversation and its adapters.
import type {
	CommandRecord,
	CommandRequest,
	CommandRun,
} from './command-contracts.ts';
import type {
	Compaction,
	CompactionPlan,
	CompactionPlanInput,
	SummarizeInput,
} from './compaction.ts';
import type { ContextBreakdown } from './context-meter.ts';
import type { ExtraTool, JsonObject } from './extra-tools.ts';
import type { TraceSubcall } from './workspace-contracts.ts';

export type ConversationPhase =
	| 'idle'
	| 'replying'
	| 'shell'
	| 'checking'
	| 'reverting'
	| 'compacting';

// text_end indexes the original marker text, not the readable notes in
// the searchable transcript. Only the saved copy needs marker_text.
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
	// Only in sessions saved while changes were reviewed: nothing sets
	// these now.
	| 'pending'
	| 'declined'
	| 'blocked';

// One file write made during an assistant turn.
export type FileChange = {
	path: string;
	// null when the file did not exist.
	before: string | null;
	after: string;
	status: ChangeStatus;
	error?: string;
	// A restored change whose before/after were too large to keep: before and
	// after are empty and only the path and status are known.
	omitted?: boolean;
};

// One provider request. Never holds prompts, replies or provider errors.
export type RequestRecord = {
	provider?: string;
	model?: string;
	// The provider's concrete model ID, when returned for a requested alias.
	response_model?: string;
	started_at: number;
	ended_at: number;
	stop_reason?: string;
	input_tokens: number;
	output_tokens: number;
	cache_read_tokens: number;
	cache_write_tokens: number;
	cost_usd: number;
	error?: string;
	// The model's context window in tokens, when the model layer knows it.
	// Kept with the request so the meter needs no model lookup.
	context_window?: number;
};

// One tool call. Never holds arguments or output, only its size.
export type ToolRecord = {
	call_id: string;
	name: string;
	started_at: number;
	ended_at: number;
	is_error: boolean;
	result_bytes: number;
};

// Raw details for the log and tool output cards. Never part of ToolRecord.
export type ToolDetail = {
	arguments: string;
	// Validated codemode input, before display masking.
	script?: string;
	output: string;
};

export type Telemetry = {
	requests: RequestRecord[];
	tools: ToolRecord[];
	commands?: CommandRecord[];
};

export type WidgetStatus = 'ok' | 'error' | 'running';

// What a live source reports. `text` is plain text the model can read; `data`
// is JSON for rendering.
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

// Something a widget can watch. `start` runs until `signal` aborts and calls
// `emit` each time the value changes.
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

// What a reply keeps of a widget it pinned: the last value, for display and for
// the transcript. `live` is false once the widget stopped or was restored.
export type WidgetRecord = {
	id: number;
	source: string;
	args: Record<string, string>;
	value: WidgetValue;
	updated_at: number;
	live?: boolean;
	// Shown in the pinned area, so the reply does not show it too.
	pinned?: boolean;
};

// What a session keeps of a pinned widget so a resume can start it again.
// `reply_id` is the reply record it was pinned from, if any.
export type PinnedWidget = {
	source: string;
	args: Record<string, string>;
	reply_id?: number;
};

// A view the model built in a reply: a validated template and the JSON data
// its script returned. The script itself is not kept.
export type ViewRecord = {
	name: string;
	template: string;
	data: unknown;
	error?: string;
};

// An image the user attached to a message. `data` is base64. A restored image
// that was too large to keep has empty data and `omitted: true`.
export type ImageAttachment = {
	name: string;
	mime: string;
	data: string;
	bytes: number;
	omitted?: boolean;
};

// Requested thinking levels. A model clamps the selection to one it supports.
export const thinking_values = [
	'off',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max',
] as const;

// What the model reasoned before and between its replies. `ms` is the time
// until its first text, and is absent while the model is still thinking.
// `text` is empty when the provider sends no reasoning.
export type Thinking = {
	text: string;
	started_at: number;
	ms?: number;
};

export type ChatMessage = {
	role: 'user' | 'assistant';
	text: string;
	// Explicit invocation: keep the expanded prompt for live replay, not display or storage.
	skill?: { name: string; prompt: string };
	// User messages only. Never part of transcript_text().
	images?: ImageAttachment[];
	// Boundaries in the joined text and command list, in queue order.
	delivery?: { length: number; commands: number; team: boolean }[];
	// Live-session detail. Persistence and model replay use transcript_text().
	changes?: FileChange[];
	check?: CheckResult;
	widgets?: WidgetRecord[];
	views?: ViewRecord[];
	commands?: CommandRun[];
	// Live display only. Read paths and contents stay out of saved transcripts.
	reads?: { at: number; path: string; failed: boolean }[];
	// Completed model rounds not yet replaced by a compaction summary.
	tool_context?: ToolContext;
	// A resumed request is context, not new telemetry to bill to a branch.
	saved_request?: RequestRecord & { breakdown?: ContextBreakdown };
	// Display thinking is never used to reconstruct model messages.
	thinking?: Thinking;
	// Assistant messages only. Never part of transcript_text().
	telemetry?: Telemetry;
	// On a user message: summarises prior turns for the model, not for display.
	compaction?: Compaction;
};

export type ChangeRequest =
	| { path: string; contents: string }
	| { path: string; old_text: string; new_text: string };

export type WorkspaceWriter = {
	// Where a model-supplied path points: `path` to pass to the methods below
	// (workspace-relative inside the workspace, absolute outside it).
	resolve(
		path: string,
		signal: AbortSignal,
	): Promise<{ path: string }>;
	// Current text, or null if the file does not exist.
	snapshot(path: string, signal: AbortSignal): Promise<string | null>;
	// Writes only if the file still matches `before` (null: still absent).
	write(
		path: string,
		before: string | null,
		after: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
	// Deletes the file only if its contents still equal `expected`.
	remove(
		path: string,
		expected: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
};

// Local searchable store for tool output too large to send to the model.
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
	// Chunks with from <= ordinal <= to (0-based, inclusive), in order.
	get(
		id: string,
		from?: number,
		to?: number,
	): { ordinal: number; title: string; content: string }[];
};

// Everything the model reports while it works on a reply.
export type ReplyEvent =
	| { type: 'text'; delta: string }
	| { type: 'thinking'; delta: string }
	| {
			type: 'tool_start';
			call_id: string;
			name: string;
			parent_call_id?: string;
	  }
	// A skill load replaces the read of its SKILL.md.
	| { type: 'skill'; name: string }
	| { type: 'read'; path: string; failed: boolean }
	| ({ type: 'tool_end' } & ToolRecord & { detail?: ToolDetail })
	| ({ type: 'request' } & RequestRecord);

export type AudioTarget = { provider?: string; model?: string };

export type TurnAudio = { provider: string; base64(): string };

export type ReplyInput = {
	// The latest message arrived while the previous task was still running.
	redirected?: boolean;
	// Only on this reply, never a message, queue item or tool result.
	audio?: TurnAudio;
	// The assembled system prompt, before the first request of a reply.
	on_prompt?: (prompt: string) => void;
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	on_event: (event: ReplyEvent) => void;
	// Only after all calls in the response have results, before steering.
	on_round?: (round: readonly unknown[]) => void;
	// Resolves to the result text the model sees. Absent: no write tools.
	on_change?: (request: ChangeRequest) => Promise<string>;
	// Run a shell command. The model layer bounds the full result text.
	on_command?: (
		request: CommandRequest,
	) => Promise<{ text: string; is_error: boolean }>;
	// Present: oversized tool output is stored here instead of failing.
	context?: ContextStore;
	// Present: the model can pin and read live widgets.
	widgets?: WidgetPort;
	// Present: the model can build views.
	views?: ViewPort;
	// Present: the model can search earlier sessions of this workspace.
	recall?: RecallPort;
	// Tools extensions add. Absent: none.
	extra_tools?: readonly ExtraTool[];
	// What extensions do before and after every tool call. Absent: nothing.
	hooks?: ToolHooks;
	// Nested calls are trace-only, separate from on_event and extension hooks.
	trace_script?: (parent_call_id: string) => TraceSubcall;
	// Called after each round of tool results, before the next request:
	// user messages sent meanwhile, to append to the turn. Usually empty.
	steer?: () => readonly SteerMessage[];
};

// A tool call as an extension sees it: any tool, built-in ones included.
export type HookedCall = {
	name: string;
	// What the model sent, unchecked.
	input: JsonObject;
};

// svarness itself asks for nothing and blocks nothing; this is how an
// extension the user added does (docs/extensions.md).
export type ToolHooks = {
	// Before the call runs: a reason blocks it, and the model reads the reason.
	before?(
		call: HookedCall,
		signal: AbortSignal,
	): Promise<string | undefined>;
	// After it ran: text to give the model in place of the result's.
	after?(
		call: HookedCall,
		result: { text: string; is_error: boolean },
		signal: AbortSignal,
	): Promise<string | undefined>;
};

// A user message added to a running turn.
export type SteerMessage = {
	text: string;
	images?: readonly ImageAttachment[];
};

// A message from an earlier session that matched a search.
export type RecallHit = {
	session_id: string;
	title: string;
	updated: number;
	// The 0-based turn the message belongs to.
	turn: number;
	role: 'user' | 'assistant';
	// A window of the message around the match; matched words sit in « ».
	excerpt: string;
	// The agent's name when the session is an agent's.
	agent?: string;
};

// What the model may do with earlier sessions of this workspace.
export type RecallPort = {
	// Messages that match the words, best first, never from the session
	// in use.
	search(query: string, limit: number): readonly RecallHit[];
};

// What the model may do with views during a reply.
export type ViewPort = {
	// Validates the template, runs the script and shows the view. Resolves to
	// a result text for the model: what was shown, or why nothing was.
	create(
		name: string,
		template: string,
		script: string,
	): Promise<string>;
};

// Runs a view script in a sandbox and resolves to its JSON return value.
export type ViewRunner = {
	run(script: string, signal: AbortSignal): Promise<unknown>;
};

// What the model may do with live widgets during a reply.
export type WidgetPort = {
	sources: WidgetSourceInfo[];
	// Starts a widget and resolves to its id and current value text.
	watch(
		source: string,
		args: Record<string, string>,
	): Promise<string>;
	// The current value text of a live widget.
	read(id: number): string;
	// Moves a live widget from the reply to the pinned area.
	pin(id: number): string;
	unwatch(id: number): string;
};

// One short prompt the user is likely to send next. Resolves undefined when
// there is nothing worth offering.
export type SuggestInput = {
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	// Told about the request once it has finished, whether it did or not.
	record?: SideRecorder;
};

// A request made beside the conversation, and what it was for.
export type SideKind = 'suggestion' | 'naming' | 'compaction';

export type SideRequest = RequestRecord & { kind: SideKind };

export type SideRecorder = (record: RequestRecord) => void;

// One name for the session, from its first exchange. Resolves undefined when
// the model's answer is not a usable name.
export type NameInput = {
	messages: readonly ChatMessage[];
	signal: AbortSignal;
	record?: SideRecorder;
};

// What became of a turn after its reply ended. The observability log keeps
// these; telemetry forgets a rewound turn.
export type TurnOutcome =
	// The check command ran after the turn. `aborted` is a check stopped
	// with the turn; any other end without exit code 0 is `failed`.
	| {
			type: 'check';
			command: string;
			status: 'passed' | 'failed' | 'aborted';
			exit_code: number | null;
			started_at: number;
			ended_at: number;
			// What the command printed, as run: the log masks and caps it.
			output: string;
	  }
	// A turn's file changes were undone (`undo`), or the turn was dropped
	// by a rewind (`rewind`; `files` says whether its changes were reverted
	// too). The counts are the whole operation's.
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
	// Records what became of the turn with this ordinal (user messages
	// before it) once its reply ended. Absent: not recorded.
	outcome?(turn_ordinal: number, outcome: TurnOutcome): void;
	// Absent: the app offers no suggestion at all.
	suggest?(input: SuggestInput): Promise<string | undefined>;
	// Absent: sessions are not named automatically.
	name?(input: NameInput): Promise<string | undefined>;
	// What filled the context of the last request. Absent for a model that
	// cannot say, or before its first request.
	breakdown?(
		messages: readonly ChatMessage[],
	): ContextBreakdown | undefined;
	// Where to compact, or undefined when it is not due or nothing older
	// than the kept turns is left to summarise. Absent: never compacts.
	plan_compaction?(
		input: CompactionPlanInput,
	): CompactionPlan | undefined;
	// A summary of the messages and its estimated size. Throws when the
	// request fails.
	summarize?(
		input: SummarizeInput,
	): Promise<{ summary: string; tokens: number }>;
};
