import type {
	CheckResult,
	FileChange,
	ViewRecord,
	WidgetRecord,
} from '@svarness/core';
import { getContext, setContext } from 'svelte';

// Components receive data through contexts the app sets; they import no stores.

// What one reply holds: the edits and check its markers point at.
export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	check(): CheckResult | undefined;
	widget(id: number): WidgetRecord | undefined;
	view(index: number): ViewRecord | undefined;
	diff_lines(): number;
	// Whether this marker node is the one that shows its change or the check.
	owns(node_id: number): boolean;
};
const PARTS = Symbol('reply-parts');
export const set_reply_parts = (parts: ReplyParts) =>
	setContext(PARTS, parts);
export const reply_parts = () =>
	getContext<ReplyParts | undefined>(PARTS);
