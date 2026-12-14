import { find_spec } from '@svarness/directives';
import { MarkdownNode } from '@svarness/markdown';
import type { NoticeDirective } from '@svarness/presentation';

// Build the same nodes the reply renderer consumes, without interpreting
// command output as Markdown or allowing reply-only record markers.
export function notice_node({
	directive,
	args,
	body,
}: NoticeDirective) {
	const spec = find_spec(directive);

	if (spec?.internal) return;

	let id = 0;

	function block(kind: string, text?: string) {
		const node = new MarkdownNode(++id, kind);
		node.closed = true;

		if (text !== undefined) node.children = [text];

		return node;
	}

	const root = block(
		spec?.kind === 'container'
			? 'directive_container'
			: 'directive_leaf',
	);

	root.attrs = { name: directive, args };

	if (Array.isArray(body)) {
		const list = block('list');
		list.children = body.map((item) => block('list_item', item));
		root.children = [list];
	} else if (body !== undefined)
		root.children = [block('paragraph', body)];

	return root;
}
