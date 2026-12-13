import { find_spec } from '@svarness/directives';
import { MarkdownNode, type MarkdownChild } from '@svarness/markdown';

// Without a container opener PFM parses ::: as the first line of a
// paragraph. A following line can belong to that same paragraph.
function closing_line(node: MarkdownNode) {
	if (node.kind !== 'paragraph') return false;
	const [line, next] = node.children;

	if (line instanceof MarkdownNode || line?.trim() !== ':::')
		return false;

	return (
		!next ||
		(next instanceof MarkdownNode &&
			(next.kind === 'soft_break' || next.kind === 'hard_break'))
	);
}

// Look only at sibling blocks: examples in code cannot close a container,
// and a missing close must not swallow another directive or tool receipt.
function find_close(children: MarkdownChild[], start: number) {
	for (let i = start + 1; i < children.length; i++) {
		const child = children[i];

		if (!(child instanceof MarkdownNode)) continue;

		if (
			child.kind === 'directive_leaf' ||
			child.kind === 'directive_container'
		)
			break;

		if (closing_line(child)) return { index: i, node: child };
	}
}

// Repair the display only. Keep the parser's nodes and saved reply intact.
export function* reply_children(root: MarkdownNode) {
	const children = root.children;

	for (let i = 0; i < children.length; i++) {
		const child = children[i];

		if (
			!(child instanceof MarkdownNode) ||
			child.kind !== 'directive_leaf' ||
			find_spec(child.attrs.name)?.kind !== 'container'
		) {
			yield child;
			continue;
		}

		const match = find_close(children, i);

		if (!match) {
			// Show the body while streaming, but wait to warn until the reply ends.
			if (root.closed) yield child;
			continue;
		}

		const { index: end, node: close } = match;
		const box = new MarkdownNode(child.id, 'directive_container');
		box.attrs = child.attrs;
		box.children = children.slice(i + 1, end);
		box.closed = true;
		yield box;
		i = end;

		if (close.children.length > 2) {
			const tail = new MarkdownNode(close.id, 'paragraph');
			tail.children = close.children.slice(2);
			yield tail;
		}
	}
}
