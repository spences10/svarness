import type {
	CheckResult,
	FileChange,
	WidgetRecord,
} from '@sth/core';
import { getContext, setContext } from 'svelte';
import type { AppServices } from '../services';

// Components receive data through contexts the app sets; they import no stores.

export type DirectiveData = {
	// The app's usage totals. Absent: the usage component says so.
	usage?(
		scope: 'session' | 'workspace',
	): ReturnType<AppServices['usage']>;
	// Reads something that changes when a turn finishes; a component that reads
	// it re-reads its data then.
	revision?(): unknown;
};
const DATA = Symbol('directive-data');
export const set_directive_data = (data: DirectiveData) =>
	setContext(DATA, data);
export const directive_data = () =>
	getContext<DirectiveData | undefined>(DATA) ?? {};

// What one reply holds: the edits and check its markers point at.
export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	check(): CheckResult | undefined;
	widget(id: number): WidgetRecord | undefined;
	diff_lines(): number;
	// Whether this marker node is the one that shows its change or the check.
	owns(node_id: number): boolean;
};
const PARTS = Symbol('reply-parts');
export const set_reply_parts = (parts: ReplyParts) =>
	setContext(PARTS, parts);
export const reply_parts = () =>
	getContext<ReplyParts | undefined>(PARTS);
