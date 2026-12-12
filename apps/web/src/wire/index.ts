// What the server sends to the page and what the page may ask for. No
// runtime dependencies, so the server and the client share it.
import type {
	ChangeStatus,
	ChatMessage,
	CheckResult,
	CommandRun,
	Compaction,
	ContextMeter,
	QueueKind,
	WidgetRecord,
} from '@svarness/core';

export type {
	ContextBreakdown,
	ContextMeter,
	UsageScope,
	UsageSummary,
} from '@svarness/core';

import type {
	AgentArchive,
	AgentRow,
	ApprovalKey,
	ApprovalValues,
	SplashFact,
	ThemeData,
} from '@svarness/view';

export type WebTheme = ThemeData;

export type WireAgent = AgentRow;

export type HistoryGroup = {
	id: string;
	title: string;
	agents: ReturnType<AgentArchive['list']>;
};

// A file change as the page sees it: the diff is computed by the server.
export type WireChange = {
	path: string;
	status: ChangeStatus;
	error?: string;
	omitted?: boolean;
	created: boolean;
	diff: string[];
};

// A model-written view. The page fetches its bundle by hash, the template's
// SHA-256; the template itself is not sent.
export type WireView = {
	name: string;
	hash: string;
	data: unknown;
	error?: string;
};

// The model's reasoning before a reply. `ms` is absent while it still thinks.
export type WireThinking = {
	text: string;
	started_at: number;
	ms?: number;
};

export type WireMessage = {
	// Stable across stream updates, never reused for a restored reply.
	key: number;
	role: 'user' | 'assistant';
	text: string;
	changes?: WireChange[];
	check?: CheckResult;
	widgets?: WidgetRecord[];
	views?: WireView[];
	commands?: CommandRun[];
	delivery?: ChatMessage['delivery'];
	// Name, size and the SHA-256 of the data. The page loads the image from
	// /images/<hash>; a restored image with no data has no hash.
	images?: { name: string; bytes: number; hash?: string }[];
	thinking?: WireThinking;
	// How long the reply took, from its telemetry; absent before a request.
	took_ms?: number;
	// User messages: the turns before it reach the model as this summary.
	compaction?: Compaction;
};

export type Phase =
	| 'idle'
	| 'replying'
	| 'checking'
	| 'reverting'
	| 'compacting';

// A message or command waiting for the turn to end (or, steering, for its
// next tool step). Images are counted, not sent.
export type WireQueued = {
	id: number;
	text: string;
	kind: QueueKind;
	images: number;
};

// A slash command the page can run.
export type WireCommand = {
	id: string;
	label: string;
	description: string;
	// Takes arguments, so choosing it completes it instead of running it.
	args: boolean;
};

// A row of a picker the page opens: what the shared picker draws.
export type WireChoice = {
	id: string;
	label: string;
	description: string;
	group?: string;
	hint?: string;
	marker?: string;
	legend?: string;
	// Words the filter matches besides the label.
	search?: string;
};

// What running a command gave the page.
export type CommandOutcome =
	| {
			kind: 'message';
			notice: {
				text: string;
				href?: string;
				role?: 'heading' | 'failure';
			}[][];
	  }
	// It changes the conversation and a reply is running: it runs after.
	| { kind: 'queued' }
	// It ran and has nothing to show.
	| { kind: 'done' }
	// It asks for a choice: the page lists the options, and the one chosen
	// goes back as a `pick` action (or, for `history`, as `resume`).
	| {
			kind: 'pick';
			pick: string;
			title: string;
			options: WireChoice[];
	  };

// A list the page opens to choose from.
export type WirePick = Extract<CommandOutcome, { kind: 'pick' }>;

// Everything except the messages.
export type WireScalars = {
	phase: Phase;
	activity: string | null;
	activity_display: string;
	// When the running turn was sent; null while idle.
	run_started_at: number | null;
	error: string | null;
	approvals?: ApprovalValues;
	widgets: WidgetRecord[];
	theme: WebTheme;
	// The header's model name, as the terminal's header shows it; empty when
	// the terminal does not say.
	model: string;
	check: string;
	queue: WireQueued[];
	// The prompt the user is most likely to send next, offered as ghost text
	// in the composer. Empty when there is none.
	suggestion: string;
	// During a reply Enter queues and Ctrl+Enter steers; false, the other
	// way round (the "Enter during a reply" setting).
	enter_queues: boolean;
	// The session's name, shown at the top right of the composer. Empty
	// before the session has a title.
	session_name: string;
	// The parent session's id when the terminal has resumed a saved agent.
	agent_parent?: string;
	saved_agent_name?: string;
	peer_notice?: string;
	// What the browser tab's title needs besides the state; null while the
	// Tab title setting is off.
	tab_title: {
		spinner: string;
		speed_ms: number;
		project: string;
	} | null;
	// The sign and facts an empty conversation shows; null while the
	// Splash setting is off.
	splash: { animate: boolean; facts: SplashFact[] } | null;
	// How full the context was at the last request. Null: no request yet, or
	// the model's window is unknown.
	meter: ContextMeter | null;
	// The agents the panel lists; empty without a team.
	agents: WireAgent[];
	// The agent whose conversation the messages and the rest of the state
	// are; null for the coordinator's own.
	viewing: string | null;
	// The slash commands the page may run now; empty while an agent's
	// conversation is shown, or when the terminal gives none.
	commands: WireCommand[];
};

export type Snapshot = WireScalars & { messages: WireMessage[] };

// Only the messages whose text changed, by index, and the new length.
export type Update = {
	count: number;
	changes: { index: number; message: WireMessage }[];
	state: WireScalars;
};

// An image the page uploads; the server checks it and measures it.
export type UploadImage = {
	name: string;
	mime: string;
	data: string;
};

// A row taken back for editing, with the id of the following row if any.
export type WireTaken = {
	text: string;
	images: UploadImage[];
	before?: number;
};

export type Action =
	| { action: 'set_activity'; value: string }
	| { action: 'set_approval'; key: ApprovalKey; value: string }
	// While a turn runs, a send is queued; steer adds it to the turn at
	// its next tool step.
	| {
			action: 'send';
			text: string;
			images?: UploadImage[];
			steer?: boolean;
			// An edited queued item: the id of the item it goes back in front of.
			before?: number;
			// An agent to send to instead of the coordinator: steers it
			// while it runs, starts a turn when it is idle. Text only.
			agent?: string;
	  }
	// Shows an agent's conversation; no name returns to the coordinator's.
	| { action: 'agent_view'; name?: string }
	// Runs a slash command in the terminal's process: `text` starts with /.
	| { action: 'command'; text: string; before?: number }
	// Applies a choice of a picker a command opened, as the terminal does when
	// the row is chosen; answers with what a command gives.
	| { action: 'pick'; pick: string; id: string }
	| { action: 'agent_stop'; name: string }
	| { action: 'agent_hide'; id: string }
	// Opens a saved agent's session, as /history does in the terminal.
	| { action: 'resume'; id: string }
	// unqueue: takes a queued item out, returning it to edit.
	| { action: 'unwatch' | 'pin' | 'unqueue'; id: number }
	| {
			action: 'stop' | 'refresh_approvals' | 'undo';
	  };

// Every action name, listed once per Action so a new action must be added here.
const action_flags: Record<Action['action'], true> = {
	set_activity: true,
	set_approval: true,
	refresh_approvals: true,
	send: true,
	agent_view: true,
	agent_stop: true,
	agent_hide: true,
	resume: true,
	unwatch: true,
	pin: true,
	unqueue: true,
	command: true,
	pick: true,
	stop: true,
	undo: true,
};

export const action_names = Object.keys(action_flags);
