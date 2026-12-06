import type {
	CheckResult,
	CommandRun,
	FileChange,
	ViewRecord,
	WidgetRecord,
} from '@svarness/core';
import { getContext, setContext } from 'svelte';

// Components receive data through contexts the app sets; they import no stores.

// What one reply holds: the edits and check its markers point at.
export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	command(index: number): CommandRun | undefined;
	check(): CheckResult | undefined;
	widget(id: number): WidgetRecord | undefined;
	view(index: number): ViewRecord | undefined;
	diff_lines(): number;
	// Moves a live widget from its reply to the pinned area.
	pin(id: number): void;
	// Whether this marker node is the one that shows its change or the check.
	owns(node_id: number): boolean;
};

const parts_key = Symbol('reply-parts');

export const set_reply_parts = (parts: ReplyParts) =>
	setContext(parts_key, parts);

export const reply_parts = () =>
	getContext<ReplyParts | undefined>(parts_key);
