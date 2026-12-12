import {
	command_failed,
	commands_summary,
	diagnostics_warning,
	read_diagnostics_summary,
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

type Receipt = {
	block: MarkdownNode;
	run?: CommandRun;
	change?: ActivityChange;
};

// The first receipt keeps the same row as more work joins it. A closed
// group still shows failures and any output explicitly opened with Ctrl+O.
function display_group(group: Receipt[], display: Display) {
	if (!group.length) return;
	const files = new Map<string, string>();
	const finished: CommandRun[] = [];
	const opened: CommandRun[] = [];
	const visible: MarkdownNode[] = [];
	let skills = 0;

	for (const { block, run, change } of group) {
		if (run) {
			const finished_run = run.status !== 'running';

			if (finished_run) finished.push(run);

			if (run.error || (finished_run && command_failed(run)))
				visible.push(block);
			else if (is_open(run)) {
				opened.push(run);
				visible.push(block);
			}
		} else if (change) {
			const { path, status, error, omitted } = change;

			if (status !== 'applied' || error || omitted)
				visible.push(block);
			else if (!files.has(path))
				files.set(path, change_label(status, is_created(change)));
		} else skills++;
	}

	if (visible.length === group.length && !opened.length) return;
	const parts = group.map(({ block }) => block);

	for (const part of parts) display.set(part.id, false);
	display.set(parts[0].id, {
		parts,
		visible,
		opened,
		summary: activity_counts(
			skills,
			commands_summary(finished),
			files.size,
		),
		paths: Array.from(
			files,
			([path, label]) => `${label} ${path}`,
		).join(' · '),
	});
}

// Only adjacent receipts share a fold. Prose, checks, views and widgets
// stay where they were inserted, both while streaming and on restore.
export function reply_activity(
	blocks: readonly MarkdownNode[],
	message: {
		commands?: readonly CommandRun[];
		changes?: readonly ActivityChange[];
	},
	compact: boolean,
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display: Display = new Map();
	const group: Receipt[] = [];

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

		if (!compact) continue;

		if (directive && directive.checked.ok) {
			const { name, checked } = directive;
			const index = Number(checked.args.index);
			const run = name === 'command' && message.commands?.[index];
			const change = name === 'change' && message.changes?.[index];

			if (run && run.status !== 'pending') {
				group.push({ block, run });
				continue;
			}

			if (change || name === 'skill') {
				group.push({ block, change: change || undefined });
				continue;
			}
		}

		if (group.length) display_group(group.splice(0), display);
	}

	display_group(group, display);

	return { owners, display };
}
