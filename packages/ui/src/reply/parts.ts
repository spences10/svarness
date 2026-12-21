import type {
	CheckResult,
	CommandRun,
	FileChange,
	ReadActivity,
	ViewRecord,
	WidgetRecord,
} from '@svarness/domain';
import { getContext, setContext } from 'svelte';

export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	command(index: number): CommandRun | undefined;
	read?(index: number): ReadActivity | undefined;
	check(): CheckResult | undefined;
	compact?(): boolean;
	open?(): boolean;
	widget(id: number): WidgetRecord | undefined;
	view(index: number): ViewRecord | undefined;
	diff_lines(): number;
	pin(id: number): void;
	owns(node_id: number): boolean;
};

const parts_key = Symbol('reply-parts');

export const set_reply_parts = (parts: ReplyParts) =>
	setContext(parts_key, parts);

export const reply_parts = () =>
	getContext<ReplyParts | undefined>(parts_key);
