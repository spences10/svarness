import type { MarkdownNode } from './document.svelte.ts';

// Provisional rendering policy for model-style markdown. PFM reads `**x**` as
// strong inside strong and `__x__` as emphasis inside emphasis, and loses the
// expression of `{x}`. Every renderer asks this module, so it changes in one place.

export type InlineRole =
	| 'strong'
	| 'emphasis'
	| 'strikethrough'
	| 'superscript'
	| 'subscript'
	| 'code'
	| 'directive'
	| 'link'
	| 'image'
	| 'break'
	| 'soft_break'
	| 'literal'
	| 'transparent'
	| 'other';

const blank = (child: string | MarkdownNode) =>
	typeof child === 'string' && !child.trim();

function sole_child(node: MarkdownNode, kind: string) {
	const kids = node.children.filter((c) => !blank(c));
	const only = kids.length === 1 ? kids[0] : undefined;

	return typeof only === 'object' && only.kind === kind;
}

// How a renderer should treat an inline node, given the node that holds it.
export function inline_role(
	node: MarkdownNode,
	parent?: MarkdownNode,
): InlineRole {
	switch (node.kind) {
		case 'strong_emphasis':
			// `**x**` is strong inside strong: render one strong.
			return parent?.kind === 'strong_emphasis' &&
				sole_child(parent, 'strong_emphasis')
				? 'transparent'
				: 'strong';
		case 'emphasis':
			// `__x__` is emphasis inside emphasis: render it as one strong.
			if (parent?.kind === 'emphasis') {
				return sole_child(parent, 'emphasis')
					? 'transparent'
					: 'strong';
			}

			return sole_child(node, 'emphasis') ? 'strong' : 'emphasis';
		case 'strikethrough':
		case 'superscript':
		case 'subscript':
		case 'link':
		case 'image':
			return node.kind;
		case 'directive_inline':
			return 'directive';
		case 'code_span':
			return 'code';
		case 'hard_break':
			return 'break';
		case 'soft_break':
			return 'soft_break';
		case 'mustache':
			return 'literal';
		default:
			return 'other';
	}
}

// The text a node shows when it is drawn as plain text (`{expr}` keeps its braces).
export function plain_text(child: string | MarkdownNode): string {
	if (typeof child === 'string') return child;

	return child.children.map(plain_text).join('');
}
