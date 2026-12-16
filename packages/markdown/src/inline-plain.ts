import {
	MarkdownDocument,
	MarkdownNode,
	type MarkdownChild,
} from './document.svelte.ts';

function flat(child: MarkdownChild): string {
	if (!(child instanceof MarkdownNode)) return child;

	if (child.kind === 'html_comment') return '';

	if (child.kind === 'soft_break' || child.kind === 'hard_break')
		return ' ';

	return child.children.map(flat).join('');
}

export function inline_plain(source: string): string {
	return flat(MarkdownDocument.parse(source).root)
		.replace(/\s+/g, ' ')
		.trim();
}
