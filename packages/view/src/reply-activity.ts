import {
	command_failed,
	commands_summary,
	diagnostics_heading,
	type CommandRun,
	type FileChange,
} from '@svarness/core';
import { validate } from '@svarness/directives';
import { plain_text, type MarkdownNode } from '@svarness/markdown';
import { is_open } from './command-fold.svelte.ts';
import {
	change_label,
	command_label,
	command_line,
	command_one_line,
	cut_to,
} from './command.ts';
import {
	activity_counts,
	diagnostics_summary,
} from './wording/message.ts';

export type ActivityChange = Pick<
	FileChange,
	'path' | 'status' | 'error' | 'omitted'
> &
	({ before: string | null } | { created: boolean });

function owner_key(
	name: string,
	args: Parameters<typeof validate>[1],
) {
	if (name === 'check') return 'check';

	if (name === 'widget' && args?.id !== undefined)
		return 'widget' + Number(args.id);

	if (
		(name === 'change' || name === 'view' || name === 'command') &&
		args?.index !== undefined
	)
		return name + Number(args.index);

	return undefined;
}

function receipt(
	{ id, attrs }: MarkdownNode,
	seen: Set<string>,
	owners: Set<number>,
	compact: boolean,
) {
	const name = String(attrs.name);
	// SAFETY: leaf arguments come from the Markdown parser; validate checks the directive's fields.
	const args = attrs.args as Parameters<typeof validate>[1];
	const key = owner_key(name, args);

	if (key) {
		if (seen.has(key)) return;
		seen.add(key);
		owners.add(id);
	}

	if (!compact || (name !== 'skill' && !key)) return;

	if (name !== 'skill' && name !== 'command' && name !== 'change')
		return;

	const checked = validate(name, args);

	if (checked.ok) return { name, index: Number(checked.args.index) };
}

function report_summary(heading: MarkdownNode, body?: MarkdownNode) {
	if (
		heading.children.length !== 1 ||
		heading.children[0] !== diagnostics_heading ||
		body?.kind !== 'code_fence' ||
		body.attrs.info !== 'text' ||
		!body.closed
	)
		return undefined;

	return diagnostics_summary(plain_text(body));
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
	const display = new Map<number, false | string>();
	const files = new Map<string, string>();
	const finished: CommandRun[] = [];
	const opened: CommandRun[] = [];
	let skills = 0;
	let running: CommandRun | undefined;
	let foldable = false;

	for (const [i, block] of blocks.entries()) {
		const { id, kind } = block;

		if (compact && kind === 'paragraph') {
			const body = blocks[i + 1];
			const summary = report_summary(block, body);

			if (summary) {
				display.set(id, false);
				display.set(body.id, summary);
			}
		}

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
