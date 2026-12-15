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

// Only the display gets read markers. Neither file paths nor markers enter
// the model's transcript, and the parser still sees an append-only stream.
export function display_reply(message: ChatMessage) {
	// Render the card, never the user's shell input as Markdown.
	if (composer_command(message)) return command_marker(0);
	const { text, reads } = message;

	if (!reads?.length) return text;
	let result = '';
	let start = 0;

	for (const [index, { at }] of reads.entries()) {
		result +=
			text.slice(start, at) + `\n\n::read(index=${index})\n\n`;
		start = at;
	}

	return result + text.slice(start);
}

// The records a reply's Markdown markers point at.
export type ReplyParts = {
	changes(): readonly FileChange[] | undefined;
	command(index: number): CommandRun | undefined;
	read?(index: number): { path: string; failed: boolean } | undefined;
	check(): CheckResult | undefined;
	// Detail defaults follow Activity and Ctrl+T.
	compact?(): boolean;
	open?(): boolean;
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
