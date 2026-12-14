import { MarkdownNode, type MarkdownChild } from '@svarness/markdown';
import type { ActivityFold } from '@svarness/presentation';
import { reply_children } from './reply-containers.ts';

export type BlockDisplay = ReadonlyMap<number, false | ActivityFold>;

const inline_kinds = new Set([
	'emphasis',
	'strong_emphasis',
	'strikethrough',
	'superscript',
	'subscript',
	'code_span',
	'link',
	'image',
	'hard_break',
	'soft_break',
	'mustache',
	'html',
	'html_comment',
	'svelte_tag',
	'directive_inline',
	'footnote_reference',
	'text',
]);

const skipped_kinds = new Set([
	'line_break',
	'definition',
	'frontmatter',
	'import_statement',
]);

type Group =
	| { key: string; items: MarkdownChild[] }
	| { key: number; node: MarkdownNode; fold?: ActivityFold };

// Each visible block keeps its node id, including the first block in a fold.
// Runs of inline content (a tight list item) share one text element.
export function markdown_groups(
	node: MarkdownNode,
	display?: BlockDisplay,
) {
	const out: Group[] = [];
	let run: MarkdownChild[] = [];

	const end_run = () => {
		if (run.some((c) => c instanceof MarkdownNode || c.trim()))
			out.push({ key: 'run' + out.length, items: run });
		run = [];
	};

	// Only reply roots have a display map. Leave literal file previews alone.
	const children = display ? reply_children(node) : node.children;

	for (const child of children) {
		if (
			!(child instanceof MarkdownNode) ||
			inline_kinds.has(child.kind)
		) {
			run.push(child);
			continue;
		}

		const fold = display?.get(child.id);

		if (fold === false || skipped_kinds.has(child.kind)) continue;
		end_run();
		out.push({ key: child.id, node: child, fold });
	}

	end_run();

	return out;
}
