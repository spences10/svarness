import {
	diagnostics_warning,
	read_diagnostics_summary,
	type FileChange,
} from '@svarness/core';
import { plain_text, type MarkdownNode } from '@svarness/markdown';
import { read_directive } from './directive-data.ts';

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

// A receipt keeps its node for the entire reply. Only its own component
// reads its changing status; the block list never depends on tool results.
export function reply_activity(
	blocks: readonly MarkdownNode[],
	compact: boolean,
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display: Display = new Map();

	for (const [i, block] of blocks.entries()) {
		if (block.kind === 'paragraph')
			display_report(blocks, i, display, compact);

		if (block.kind !== 'directive_leaf') continue;
		const { record } = read_directive(block);

		if (!record) continue;

		if (seen.has(record)) display.set(block.id, false);
		else {
			seen.add(record);
			owners.add(block.id);
		}
	}

	return { owners, display };
}
