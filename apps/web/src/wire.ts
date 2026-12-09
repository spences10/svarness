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
import {
	image_too_many,
	max_attachment_bytes,
	max_images,
} from '@svarness/core/image-limits';

export type {
	ContextBreakdown,
	ContextMeter,
	UsageScope,
	UsageSummary,
} from '@svarness/core';

import {
	approval_field,
	type ApprovalKey,
	type ApprovalValues,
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

export type HistoryEntry = {
	name: string;
	status: string;
	messages: WireMessage[];
};

export type HistoryResponse = HistoryGroup[] | HistoryEntry;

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
				| 'undo';
	  };

// Every action name, listed once per Action so a new action must be added here.
const action_flags: Record<Action['action'], true> = {
	set_approval: true,
	send: true,
	agent_view: true,
	agent_stop: true,
	agent_hide: true,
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

export const max_text = 100_000;
export const max_after = 1_000_000;
export const max_name = 255;

// Room for max_images base64 images at the size limit, plus the text (a
// character escapes to at most six bytes of JSON).
export const max_body =
	Math.ceil((max_images * max_attachment_bytes * 4) / 3) +
	max_text * 6;

const no_args = new Set([
	'merge',
	'keep',
	'discard',
	'stop',
	'continue',
	'decline',
	'toggle_mode',
	'undo',
]);

type ParsedAction =
	| { ok: true; action: Action }
	| { ok: false; error: string };

// The first field of the body that is not in `allowed`.
const extra = (record: Record<string, unknown>, allowed: string[]) =>
	Object.keys(record).find((k) => !allowed.includes(k));

// A send: text, and optionally images, a place in the queue or an agent.
function parse_send(record: Record<string, unknown>): ParsedAction {
	const bad = extra(record, [
		'action',
		'text',
		'images',
		'steer',
		'before',
		'agent',
	]);

	if (bad) return { ok: false, error: `Unknown field "${bad}".` };
	const { text, images, steer, before, agent } = record;

	if (
		agent !== undefined &&
		(typeof agent !== 'string' || !agent_name(agent))
	)
		return { ok: false, error: 'agent must be a name.' };

	if (typeof text !== 'string' || !text.trim())
		return { ok: false, error: 'text must be a non-empty string.' };

	if (text.length > max_text)
		return { ok: false, error: 'text is too long.' };

	if (steer !== undefined && typeof steer !== 'boolean')
		return { ok: false, error: 'steer must be a boolean.' };

	if (before !== undefined && !positive_id(before))
		return {
			ok: false,
			error: 'before must be a positive integer.',
		};
	const uploads = parse_images(images);

	if (typeof uploads === 'string')
		return { ok: false, error: uploads };

	return {
		ok: true,
		action: {
			action: 'send',
			text,
			...(uploads && { images: uploads }),
			...(steer && { steer }),
			...(typeof before === 'number' && { before }),
			...(typeof agent === 'string' && { agent }),
		},
	};
}

// Opening an agent's conversation, or stopping the agent.
function parse_agent_action(
	name: 'agent_view' | 'agent_stop',
	record: Record<string, unknown>,
): ParsedAction {
	const bad = extra(record, ['action', 'name']);

	if (bad) return { ok: false, error: `Unknown field "${bad}".` };
	const { name: agent } = record;

	if (agent === undefined && name === 'agent_view')
		return { ok: true, action: { action: name } };

	if (typeof agent !== 'string' || !agent_name(agent))
		return { ok: false, error: 'name must be a name.' };

	return { ok: true, action: { action: name, name: agent } };
}

// Strict: unknown actions, unknown or mistyped fields and oversized text are
// all rejected, never coerced.
export function parse_action(body: unknown): ParsedAction {
	if (!body || typeof body !== 'object' || Array.isArray(body))
		return { ok: false, error: 'Body must be a JSON object.' };
	const record = body as Record<string, unknown>;
	const name = record.action;

	if (name === 'send') return parse_send(record);

	if (name === 'set_approval') {
		const field =
			typeof record.key === 'string'
				? approval_field(record.key)
				: undefined;

		const value = record.value;

		if (
			extra(record, ['action', 'key', 'value']) ||
			!field ||
			typeof value !== 'string' ||
			!field.options.some((o) => o.value === value)
		)
			return {
				ok: false,
				error: 'Unknown approval setting or value.',
			};

		return {
			ok: true,
			action: { action: name, key: field.key, value },
		};
	}

	if (name === 'agent_view' || name === 'agent_stop')
		return parse_agent_action(name, record);

	if (name === 'agent_hide') {
		const { id } = record;

		if (
			extra(record, ['action', 'id']) ||
			typeof id !== 'string' ||
			!agent_name(id)
		)
			return {
				ok: false,
				error: 'Expected a saved agent session id.',
			};

		return { ok: true, action: { action: name, id } };
	}

	if (name === 'unwatch' || name === 'pin' || name === 'unqueue') {
		const bad = extra(record, ['action', 'id']);

		if (bad) return { ok: false, error: `Unknown field "${bad}".` };
		const { id } = record;

		if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1)
			return { ok: false, error: 'id must be a positive integer.' };

		return { ok: true, action: { action: name, id } };
	}

	if (name === 'approve' || name === 'approve_all') {
		const bad = extra(record, ['action', 'after']);

		if (bad) return { ok: false, error: `Unknown field "${bad}".` };
		const { after } = record;

		if (after !== undefined && typeof after !== 'string')
			return { ok: false, error: 'after must be a string.' };

		if (typeof after === 'string' && after.length > max_after)
			return { ok: false, error: 'after is too long.' };

		return { ok: true, action: { action: name, after } };
	}

	if (typeof name === 'string' && no_args.has(name)) {
		const bad = extra(record, ['action']);

		if (bad) return { ok: false, error: `Unknown field "${bad}".` };

		return {
			ok: true,
			action: { action: name } as Action,
		};
	}

	return { ok: false, error: 'Unknown action.' };
}

const agent_name = (name: string) =>
	!!name.trim() && name.length <= max_name;

const positive_id = (id: unknown) =>
	typeof id === 'number' && Number.isSafeInteger(id) && id >= 1;

// The uploads of a send, or why they are refused.
function parse_images(
	images: unknown,
): UploadImage[] | undefined | string {
	if (images === undefined) return undefined;

	if (!Array.isArray(images)) return 'images must be an array.';

	if (images.length > max_images) return image_too_many;
	const uploads: UploadImage[] = [];

	for (const item of images) {
		const fields =
			item && typeof item === 'object' && !Array.isArray(item)
				? (item as Record<string, unknown>)
				: undefined;

		if (
			!fields ||
			Object.keys(fields).some(
				(k) => k !== 'name' && k !== 'mime' && k !== 'data',
			) ||
			typeof fields.name !== 'string' ||
			!fields.name ||
			fields.name.length > max_name ||
			typeof fields.mime !== 'string' ||
			typeof fields.data !== 'string'
		)
			return 'Each image needs a name, mime and data string.';
		uploads.push({
			name: fields.name,
			mime: fields.mime,
			data: fields.data,
		});
	}

	return uploads;
}
