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
import {
	change_label,
	command_label,
	command_line,
	command_one_line,
	cut_to,
} from './command.ts';
import { read_directive } from './directive-data.ts';
import { activity_counts } from './wording/message.ts';

export type ActivityChange = Pick<
	FileChange,
	'path' | 'status' | 'error' | 'omitted'
> &
	({ before: string | null } | { created: boolean });

function receipt(
	block: MarkdownNode,
	seen: Set<string>,
	owners: Set<number>,
	compact: boolean,
) {
	const { name, spec, checked } = read_directive(block);

	if (!spec?.internal || !checked.ok) return;

	const { index, id } = checked.args;

	if (name !== 'skill') {
		const key = `${name}:${index ?? id ?? ''}`;

		if (seen.has(key)) return;
		seen.add(key);
		owners.add(block.id);
	}

	if (
		compact &&
		(name === 'skill' || name === 'command' || name === 'change')
	)
		return { name, index: Number(index) };
}

type DiagnosticFold = { summary?: string; parts: MarkdownNode[] };

function display_report(
	blocks: readonly MarkdownNode[],
	index: number,
	display: Map<number, false | DiagnosticFold>,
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

function applied_change(change?: ActivityChange) {
	if (change?.status !== 'applied' || change.error || change.omitted)
		return undefined;

	const created =
		'created' in change ? change.created : change.before === null;

	return {
		path: change.path,
		label: change_label(change.status, created),
	};
}

// The same top-level blocks drive both screens, live and on restore. The
// first marker for each record owns it, even when its details are folded.
export function reply_activity(
	blocks: readonly MarkdownNode[],
	message: {
		commands?: readonly CommandRun[];
		changes?: readonly ActivityChange[];
	},
	{
		compact,
		expanded,
		room,
	}: { compact: boolean; expanded: boolean; room: number },
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display = new Map<number, false | DiagnosticFold>();
	const files = new Map<string, string>();
	const finished: CommandRun[] = [];
	const opened: CommandRun[] = [];
	let skills = 0;
	let running: CommandRun | undefined;
	let foldable = false;

	for (const [i, block] of blocks.entries()) {
		const { id, kind } = block;

		if (kind === 'paragraph')
			display_report(blocks, i, display, compact);

		if (kind !== 'directive_leaf') continue;
		const item = receipt(block, seen, owners, compact);

		if (!item) continue;
		const { name, index } = item;

		if (name === 'skill') {
			skills++;
		} else if (name === 'command') {
			const run = message.commands?.[index];

			if (!run || run.status === 'pending') continue;

			if (run.status === 'running') running = run;
			else {
				finished.push(run);

				if (command_failed(run)) continue;
			}

			if (run.error) continue;
			foldable = true;

			// Ctrl+O reveals just this card without opening the group.
			if (is_open(run)) {
				opened.push(run);
				continue;
			}
		} else {
			const change = applied_change(message.changes?.[index]);

			if (!change) continue;

			if (!files.has(change.path))
				files.set(change.path, change.label);
		}

		if (!expanded) display.set(id, false);
	}

	const summary = running
		? cut_to(
				`${command_label(running)} ${command_one_line(command_line(running))}`,
				Math.max(1, room - 2),
			)
		: activity_counts(
				skills,
				foldable ? commands_summary(finished) : '',
				files.size,
			);

	return {
		owners,
		display,
		opened,
		summary,
		paths: Array.from(
			files,
			([path, label]) => `${label} ${path}`,
		).join(' · '),
	};
}
