import type {
	CheckResult,
	CommandRun,
	ContextBreakdown,
	SessionTrace,
	TraceSpanDetail,
	WidgetRecord,
} from '@svarness/core';
import { getContext, setContext } from 'svelte';
import type {
	UsageScope,
	UsageSummary,
	WebTheme,
	WireChange,
	WireView,
} from '../wire/index.ts';

// Components receive data through contexts the app sets; they import no stores.

export type AppData = {
	// The clock the "updated Xs ago" headers read.
	now(): number;
	usage(scope: UsageScope): Promise<UsageSummary>;
	// What filled the last request's context. Absent: the page shows none.
	context?(): Promise<ContextBreakdown | null>;
	// Something that changes when a turn finishes; usage re-reads then.
	revision(): unknown;
	// A session's trace and one of its spans; the current session without an id.
	trace?(session: string | undefined): Promise<SessionTrace>;
	trace_span?(
		session: string | undefined,
		id: number,
	): Promise<TraceSpanDetail>;
	// Something that changes with every update the terminal pushes, so the
	// trace follows a running turn without polling.
	pulse?(): unknown;
	// The terminal's theme, for view frames, which cannot read the page's CSS.
	theme?(): WebTheme;
	// Moves a live widget from its reply to the pinned area.
	pin?(id: number): void;
	// Opens a saved session in the conversation, then shows the chat.
	resume?(id: string): Promise<void>;
};

export const app_key = Symbol('app-data');
export const set_app = (data: AppData) => setContext(app_key, data);

export const get_app = () =>
	getContext<AppData | undefined>(app_key) ?? {
		now: () => Date.now(),
		usage: () => Promise.reject(new Error('unavailable')),
		revision: () => 0,
	};

// What one reply holds: the edits, check and widgets its markers point at.
export type ReplyParts = {
	changes(): readonly WireChange[] | undefined;
	command(index: number): CommandRun | undefined;
	check(): CheckResult | undefined;
	widget(id: number): WidgetRecord | undefined;
	view(index: number): WireView | undefined;
	// Whether this marker node is the one that shows its change or the check.
	owns(node_id: number): boolean;
};

export const parts_key = Symbol('reply-parts');

export const set_reply_parts = (parts: ReplyParts) =>
	setContext(parts_key, parts);

export const reply_parts = () =>
	getContext<ReplyParts | undefined>(parts_key);
