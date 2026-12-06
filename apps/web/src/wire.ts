// What the server sends to the page and what the page may ask for. No
// runtime dependencies, so the server and the client share it.
import type {
	ChangeStatus,
	CheckResult,
	Mode,
	WidgetRecord,
} from '@svarness/core';
import type { ThemeData } from '@svarness/view';

export type WebTheme = ThemeData;

// A file change as the page sees it: the diff is computed by the server.
export type WireChange = {
	path: string;
	status: ChangeStatus;
	error?: string;
	omitted?: boolean;
	created: boolean;
	diff: string[];
};

export type WirePending = WireChange & {
	// The proposed text, for the Edit box.
	after: string;
};

// A model-written view. The page fetches its bundle by hash, the template's
// SHA-256; the template itself is not sent.
export type WireView = {
	name: string;
	hash: string;
	data: unknown;
	error?: string;
};

export type WireMessage = {
	role: 'user' | 'assistant';
	text: string;
	changes?: WireChange[];
	check?: CheckResult;
	widgets?: WidgetRecord[];
	views?: WireView[];
	// Name and size only; the page never receives the image bytes.
	images?: { name: string; bytes: number }[];
};

export type Phase = 'idle' | 'replying' | 'checking' | 'reverting';

// Everything except the messages.
export type WireScalars = {
	phase: Phase;
	activity: string | null;
	error: string | null;
	mode: Mode;
	pending: WirePending | null;
	widgets: WidgetRecord[];
	theme: WebTheme;
	check: string;
};

export type Snapshot = WireScalars & { messages: WireMessage[] };

// Only the messages whose text changed, by index, and the new length.
export type Update = {
	count: number;
	changes: { index: number; message: WireMessage }[];
	state: WireScalars;
};

export type UsageSummary = {
	totals: {
		turns: number;
		requests: number;
		tools: number;
		tool_errors: number;
		input_tokens: number;
		output_tokens: number;
		cache_read_tokens: number;
		cost_usd: number;
		duration_ms: number;
	};
	tools: {
		name: string;
		calls: number;
		errors: number;
		avg_ms: number;
	}[];
};

export type Action =
	| { action: 'send'; text: string }
	| { action: 'approve' | 'approve_all'; after?: string }
	| { action: 'stop' | 'decline' | 'toggle_mode' | 'undo' };

export const MAX_TEXT = 100_000;
export const MAX_AFTER = 1_000_000;

const NO_ARGS = new Set(['stop', 'decline', 'toggle_mode', 'undo']);

// Strict: unknown actions, unknown or mistyped fields and oversized text are
// all rejected, never coerced.
export function parse_action(
	body: unknown,
): { ok: true; action: Action } | { ok: false; error: string } {
	if (!body || typeof body !== 'object' || Array.isArray(body))
		return { ok: false, error: 'Body must be a JSON object.' };
	const record = body as Record<string, unknown>;
	const name = record.action;
	const extra = (allowed: string[]) =>
		Object.keys(record).find((k) => !allowed.includes(k));
	if (name === 'send') {
		const bad = extra(['action', 'text']);
		if (bad) return { ok: false, error: `Unknown field "${bad}".` };
		const { text } = record;
		if (typeof text !== 'string' || !text.trim())
			return { ok: false, error: 'text must be a non-empty string.' };
		if (text.length > MAX_TEXT)
			return { ok: false, error: 'text is too long.' };
		return { ok: true, action: { action: 'send', text } };
	}
	if (name === 'approve' || name === 'approve_all') {
		const bad = extra(['action', 'after']);
		if (bad) return { ok: false, error: `Unknown field "${bad}".` };
		const { after } = record;
		if (after !== undefined && typeof after !== 'string')
			return { ok: false, error: 'after must be a string.' };
		if (typeof after === 'string' && after.length > MAX_AFTER)
			return { ok: false, error: 'after is too long.' };
		return { ok: true, action: { action: name, after } };
	}
	if (typeof name === 'string' && NO_ARGS.has(name)) {
		const bad = extra(['action']);
		if (bad) return { ok: false, error: `Unknown field "${bad}".` };
		return {
			ok: true,
			action: { action: name } as Action,
		};
	}
	return { ok: false, error: 'Unknown action.' };
}
