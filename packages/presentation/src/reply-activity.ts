import {
	diagnostics_warning,
	read_diagnostics_summary,
	report_container,
} from '@svarness/core';
import type { WidgetRecord } from '@svarness/domain';
import { MarkdownNode, plain_text } from '@svarness/markdown';
import { read_directive } from './directive-data.ts';

export type ActivityFold = {
	summary?: string;
	foldable?: boolean;
	parts: MarkdownNode[];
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

export function reply_activity(
	blocks: readonly MarkdownNode[],
	compact: boolean,
	widget: (id: number) => WidgetRecord | undefined,
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display: Display = new Map();

	for (const [i, block] of blocks.entries()) {
		if (block.kind === 'paragraph')
			display_report(blocks, i, display, compact);

		if (
			block.kind === 'directive_container' &&
			block.attrs.name === report_container
		) {
			const [heading, ...parts] = block.children.filter(
				(child): child is MarkdownNode =>
					child instanceof MarkdownNode &&
					child.kind !== 'line_break',
			);

			if (heading?.kind === 'code_fence')
				display.set(block.id, {
					summary: plain_text(heading),
					foldable: compact && parts.length > 0,
					parts,
				});
		}

		if (block.kind !== 'directive_leaf') continue;
		const { name, checked, record } = read_directive(block);

		if (!record) continue;

		if (
			seen.has(record) ||
			(name === 'widget' &&
				checked.ok &&
				!widget(Number(checked.args.id)))
		) {
			display.set(block.id, false);
		} else {
			seen.add(record);
			owners.add(block.id);
		}
	}

	return { owners, display };
}
