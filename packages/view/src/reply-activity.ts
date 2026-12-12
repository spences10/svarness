import {
	command_failed,
	diagnostics_warning,
	read_diagnostics_summary,
	type ChatMessage,
	type CommandRun,
	type FileChange,
} from '@svarness/core';
import { plain_text, type MarkdownNode } from '@svarness/markdown';
import { is_open } from './command-fold.svelte.ts';
import { change_label, is_created } from './command.ts';
import { read_directive } from './directive-data.ts';
import { activity_counts } from './wording/message.ts';

// The terminal computes a diff locally; the twin receives it from the server.
export type ActivityChange =
	| FileChange
	| (Pick<FileChange, 'path' | 'status' | 'error' | 'omitted'> & {
			created: boolean;
			diff: readonly string[];
	  });

export type ActivityFold = {
	summary?: string;
	parts: MarkdownNode[];
	paths?: string;
	visible?: MarkdownNode[];
	opened?: CommandRun[];
};

type Display = Map<number, false | ActivityFold>;

function display_report(
	blocks: readonly MarkdownNode[],
	index: number,
	display: Display,
	compact: boolean,
) {
	const heading = blocks[index];
	const body = blocks[index + 1];

	if (
		heading.children.length !== 1 ||
		body?.kind !== 'code_fence' ||
		!body.closed ||
		(body.attrs.info !== 'text' &&
			body.attrs.info !== diagnostics_warning)
	)
		return;

	const title = plain_text(heading);

	if (heading.children[0] !== title) return;

	const summary = read_diagnostics_summary(title, () =>
		plain_text(body),
	);

	if (!summary) return;

	const parts = [body];

	for (let i = index + 2; i < blocks.length; i++) {
		const next = blocks[i];

		if (
			next.kind !== 'code_fence' ||
			!next.closed ||
			next.attrs.info !== diagnostics_warning
		)
			break;
		parts.push(next);
		display.set(next.id, false);
	}

	if (compact) display.set(heading.id, false);
	display.set(body.id, {
		summary: compact ? summary : undefined,
		parts,
	});
}

type ActivityMessage = {
	commands?: readonly CommandRun[];
	changes?: readonly ActivityChange[];
	reads?: ChatMessage['reads'];
};

// The first receipt keeps its row. Failures and output opened with Ctrl+O
// stay visible even when the rest of the group is folded.
class ActivityGroup {
	parts: MarkdownNode[] = [];
	visible: MarkdownNode[] = [];
	opened: CommandRun[] = [];
	files = new Map<string, string>();
	commands = 0;
	edits = 0;
	reads = 0;
	skills = 0;
	failed = 0;

	add(
		block: MarkdownNode,
		name: string,
		index: number,
		message: ActivityMessage,
	) {
		if (name === 'command') {
			const run = message.commands?.[index];

			if (
				!run ||
				run.status === 'pending' ||
				run.status === 'running'
			)
				return false;
			this.commands++;

			if (run.error || command_failed(run)) {
				this.failed++;
				this.visible.push(block);
			} else if (is_open(run)) {
				this.opened.push(run);
				this.visible.push(block);
			}
		} else if (name === 'read') {
			const read = message.reads?.[index];

			if (!read) return false;
			this.reads++;

			if (read.failed) {
				this.failed++;
				this.visible.push(block);
			}
		} else if (name === 'change') {
			const change = message.changes?.[index];

			if (!change) return false;
			const { path, status, error, omitted } = change;

			if (status !== 'applied' || error || omitted)
				this.visible.push(block);
			else {
				this.edits++;

				if (!this.files.has(path))
					this.files.set(
						path,
						change_label(status, is_created(change)),
					);
			}
		} else if (name === 'skill') this.skills++;
		else return false;
		this.parts.push(block);

		return true;
	}

	fold(display: Display) {
		const { parts, visible, opened, files } = this;

		if (visible.length === parts.length && !opened.length) return;

		for (const part of parts) display.set(part.id, false);
		display.set(parts[0].id, {
			parts,
			visible,
			opened,
			summary: activity_counts(this),
			paths: Array.from(
				files,
				([path, label]) => `${label} ${path}`,
			).join(' · '),
		});
	}
}

// Only adjacent receipts share a fold. Prose, checks, views and widgets
// stay where they were inserted, both while streaming and on restore.
export function reply_activity(
	blocks: readonly MarkdownNode[],
	message: ActivityMessage,
	compact: boolean,
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display: Display = new Map();
	let group: ActivityGroup | undefined;

	for (const [i, block] of blocks.entries()) {
		if (block.kind === 'paragraph')
			display_report(blocks, i, display, compact);

		const directive =
			block.kind === 'directive_leaf' && read_directive(block);

		if (directive && directive.record) {
			if (seen.has(directive.record)) {
				display.set(block.id, false);
				continue;
			}

			seen.add(directive.record);
			owners.add(block.id);
		}

		if (compact && directive && directive.checked.ok) {
			const { name, checked } = directive;
			const index = Number(checked.args.index);
			group ??= new ActivityGroup();

			if (group.add(block, name, index, message)) continue;
		}

		group?.fold(display);
		group = undefined;
	}

	group?.fold(display);

	return { owners, display };
}
