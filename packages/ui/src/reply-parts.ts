import type {
	ChatMessage,
	CheckResult,
	CommandRun,
	FileChange,
	ViewRecord,
	WidgetRecord,
} from '@svarness/core';
import type { ActivityChange } from '@svarness/view';
import { getContext, setContext } from 'svelte';

// On the page, image bytes and view templates stay on the server.
export type TranscriptMessage = Omit<
	ChatMessage,
	'images' | 'changes' | 'views'
> & {
	key?: number;
	took_ms?: number;
	images?: readonly { name: string; hash?: string }[];
	changes?: readonly ActivityChange[];
	views?: readonly unknown[];
};

// Components receive data through contexts the app sets; they import no stores.

// What one reply holds: the edits, check, widgets and views its markers
// point at. The terminal holds core's FileChange and ViewRecord; the web holds
// what the server sent, so a reader names the ones its app uses.
export type ReplyParts<Change = FileChange, View = ViewRecord> = {
	changes(): readonly Change[] | undefined;
	command(index: number): CommandRun | undefined;
	check(): CheckResult | undefined;
	// Independent details follow Activity and Ctrl+T, not the group click.
	compact?(): boolean;
	open?(): boolean;
	widget(id: number): WidgetRecord | undefined;
	view(index: number): View | undefined;
	diff_lines(): number;
	// Moves a live widget from its reply to the pinned area.
	pin(id: number): void;
	// Whether this marker node is the one that shows its change or the check.
	owns(node_id: number): boolean;
};

const parts_key = Symbol('reply-parts');

export const set_reply_parts = <Change, View>(
	parts: ReplyParts<Change, View>,
) => setContext(parts_key, parts);

export const reply_parts = <
	Change = FileChange,
	View = ViewRecord,
>() => getContext<ReplyParts<Change, View> | undefined>(parts_key);
