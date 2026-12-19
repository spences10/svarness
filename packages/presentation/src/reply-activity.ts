import { report_container } from '@svarness/core';
import type { WidgetRecord } from '@svarness/domain';
import { MarkdownNode, plain_text } from '@svarness/markdown';
import { read_directive } from './directive-data.ts';

export type ActivityFold = {
	summary: string;
	foldable: boolean;
	parts: MarkdownNode[];
};

type Display = Map<number, false | ActivityFold>;

export function reply_activity(
	blocks: readonly MarkdownNode[],
	compact: boolean,
	widget: (id: number) => WidgetRecord | undefined,
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display: Display = new Map();

	for (const block of blocks) {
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
