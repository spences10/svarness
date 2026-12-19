import { command_marker, composer_command } from '@svarness/core';
import type {
	ChatMessage,
	CheckResult,
	CommandRun,
	FileChange,
	ViewRecord,
	WidgetRecord,
} from '@svarness/domain';
import { getContext, setContext } from 'svelte';

export function display_reply(message: ChatMessage) {
	if (composer_command(message)) return command_marker(0);
	const { text, reads } = message;

	if (!reads?.length) return message.display_text ?? text;
	let result = '';
	let start = 0;

	for (const [index, { at }] of reads.entries()) {
		result +=
			text.slice(start, at) + `\n\n::read(index=${index})\n\n`;
		start = at;
	}

	return result + text.slice(start);
}

export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	command(index: number): CommandRun | undefined;
	read?(index: number): { path: string; failed: boolean } | undefined;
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
