// What the server sends to the page and what the page may ask for. No
// runtime dependencies, so the server and the client share it.
import type {
	ChangeStatus,
	CheckResult,
	CommandRun,
	Compaction,
	ContextMeter,
	Mode,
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
	ApprovalKey,
	ApprovalValues,
	SplashFact,
} from '@svarness/view';
import type {
	AgentArchive,
	AgentRow,
	BranchFileDiff,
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
	outside?: boolean;
	reason?: string;
	omitted?: boolean;
	created: boolean;
	diff: string[];
};

export type WirePending = WireChange & {
	// The proposed text, for the Edit box.
	after: string;
};

// The branch an agent left, waiting to be merged, kept or discarded; the
// diff is split into files by the server.
export type WireBranch = {
	agent: string;
	branch: string;
	commits: number;
	diffstat: string;
	files: BranchFileDiff[];
	loading: boolean;
	busy: boolean;
	// Why the diff is missing, or why the last merge or discard did not happen.
	error: string | null;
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
	role: 'user' | 'assistant';
	text: string;
	changes?: WireChange[];
	check?: CheckResult;
	widgets?: WidgetRecord[];
	views?: WireView[];
	commands?: CommandRun[];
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

// Everything except the messages.
export type WireScalars = {
	phase: Phase;
	activity: string | null;
	// When the running turn was sent; null while idle.
	run_started_at: number | null;
	error: string | null;
	mode: Mode;
	pending: WirePending | null;
	// A shell command waiting for review.
	pending_command: CommandRun | null;
	// A kept branch waiting for the user: the oldest review when it is one,
	// or the open agent's own.
	pending_branch: WireBranch | null;
	// The agent the shown review waits for; null for the coordinator's own.
	review_agent: string | null;
	// How many more reviews wait behind the one shown.
	review_more: number;
	approvals?: ApprovalValues;
	widgets: WidgetRecord[];
	theme: WebTheme;
	// The header's model name, as the terminal's header shows it; empty when
	// the terminal does not say.
	model: string;
	check: string;
	queue: WireQueued[];
	// Set while the turn waits at its tool round limit: the rounds that
	// continue allows again. stop ends the turn.
	round_limit: number | null;
	// The prompt the user is most likely to send next, offered as ghost text
	// in the composer. Empty when there is none.
	suggestion: string;
	// The session's name, shown at the top right of the composer. Empty
	// before the session has a title.
	session_name: string;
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

export type Action =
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
	| { action: 'agent_stop'; name: string }
	| { action: 'agent_hide'; id: string }
	// Opens a saved agent's session, as /history does in the terminal.
	| { action: 'resume'; id: string }
	// Of a kept branch: merge it into the checkout, keep it, or delete it.
	| { action: 'merge' | 'keep' | 'discard' }
	| { action: 'approve' | 'approve_all'; after?: string }
	// unqueue: takes a queued item out, returning it to edit.
	| { action: 'unwatch' | 'pin' | 'unqueue'; id: number }
	| {
			action:
				| 'stop'
				| 'continue'
				| 'decline'
				| 'toggle_mode'
				| 'refresh_approvals'
				| 'undo';
	  };

// Every action name, listed once per Action so a new action must be added here.
const action_flags: Record<Action['action'], true> = {
	set_approval: true,
	refresh_approvals: true,
	send: true,
	agent_view: true,
	agent_stop: true,
	agent_hide: true,
	resume: true,
	merge: true,
	keep: true,
	discard: true,
	approve: true,
	approve_all: true,
	unwatch: true,
	pin: true,
	unqueue: true,
	stop: true,
	continue: true,
	decline: true,
	toggle_mode: true,
	undo: true,
};

export const action_names = Object.keys(action_flags);
