import type { read_activity } from '@svarness/core';
import type {
	CheckResult,
	CommandRun,
	FileChange,
	Thinking,
	ViewRecord,
	WidgetRecord,
} from '@svarness/domain';
import {
	change_row,
	command_row,
	type CodeColors,
	type TextWidth,
} from '@svarness/presentation';
import { getContext, setContext } from 'svelte';

export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	latest?(): CommandRun | undefined;
	command(index: number): CommandRun | undefined;
	read?(index: number): ReturnType<typeof read_activity>;
	thinking?(index: number): Thinking | undefined;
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

export const set_reply_parts = (parts: ReplyParts | undefined) =>
	setContext(parts_key, parts);

export const reply_parts = () =>
	getContext<ReplyParts | undefined>(parts_key);

export function reply_fold(
	parts: ReplyParts | undefined,
	foldable: boolean,
) {
	return {
		open: parts?.open?.(),
		foldable: foldable && (parts ? !!parts.compact?.() : true),
	};
}

export function activity_row(
	parts: ReplyParts | undefined,
	name: string,
	index: number,
	theme: CodeColors,
	room: () => number,
	measure: TextWidth,
) {
	if (!parts || (name !== 'change' && name !== 'command')) return;
	const layout = { theme, room, measure, limit: parts.diff_lines() };

	if (name === 'command') {
		const run = parts.command(index);

		return (
			run && command_row(run, layout, () => parts.latest?.() === run)
		);
	}

	const change = parts.changes()?.[index];

	if (!change) return;
	const row = change_row(change, layout);

	return { ...row, ...reply_fold(parts, row.foldable) };
}
