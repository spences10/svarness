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
	is_created,
} from './command.ts';
import { read_directive } from './directive-data.ts';
import { activity_counts } from './wording/message.ts';

// The terminal computes a diff locally; the twin receives it from the server.
export type ActivityChange =
	| FileChange
	| (Pick<FileChange, 'path' | 'status' | 'error' | 'omitted'> & {
			created: boolean;
			diff: readonly string[];
	  });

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

// Keep the first label: creating a file then editing it still counts as a creation.
function record_file(
	files: Map<string, string>,
	change: ActivityChange,
) {
	const { path, status, error, omitted } = change;

	if (status !== 'applied' || error || omitted) return false;

	if (!files.has(path))
		files.set(path, change_label(status, is_created(change)));

	return true;
}

// The same top-level blocks drive both screens, live and on restore. The
// first marker for each record owns it, even when its details are folded.
export function reply_activity(
	blocks: readonly MarkdownNode[],
	message: {
		commands?: readonly CommandRun[];
		changes?: readonly ActivityChange[];
	},
	options: { compact: boolean; expanded: boolean; room: number },
) {
	const { compact, expanded, room } = options;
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
		const { name, record, checked } = read_directive(block);

		if (record) {
			if (seen.has(record)) continue;
			seen.add(record);
			owners.add(id);
		}

		if (!compact || !checked.ok) continue;
		const index = Number(checked.args.index);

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
		} else if (name === 'change') {
			const change = message.changes?.[index];

			if (!change || !record_file(files, change)) continue;
		} else continue;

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
