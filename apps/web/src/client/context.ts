import type { CheckResult, WidgetRecord } from '@svarness/core';
import { getContext, setContext } from 'svelte';
import type {
	UsageSummary,
	WebTheme,
	WireChange,
	WireView,
} from '../wire';

// Components receive data through contexts the app sets; they import no stores.

export type AppData = {
	// The clock the "updated Xs ago" headers read.
	now(): number;
	usage(scope: 'session' | 'workspace'): Promise<UsageSummary>;
	// Something that changes when a turn finishes; usage re-reads then.
	revision(): unknown;
	// The terminal's theme, for view frames, which cannot read the page's CSS.
	theme?(): WebTheme;
};
export const APP = Symbol('app-data');
export const set_app = (data: AppData) => setContext(APP, data);
export const get_app = () =>
	getContext<AppData | undefined>(APP) ?? {
		now: () => Date.now(),
		usage: () => Promise.reject(new Error('unavailable')),
		revision: () => 0,
	};

// What one reply holds: the edits, check and widgets its markers point at.
export type ReplyParts = {
	changes(): readonly WireChange[] | undefined;
	check(): CheckResult | undefined;
	widget(id: number): WidgetRecord | undefined;
	view(index: number): WireView | undefined;
	// Whether this marker node is the one that shows its change or the check.
	owns(node_id: number): boolean;
};
export const PARTS = Symbol('reply-parts');
export const set_reply_parts = (parts: ReplyParts) =>
	setContext(PARTS, parts);
export const reply_parts = () =>
	getContext<ReplyParts | undefined>(PARTS);
