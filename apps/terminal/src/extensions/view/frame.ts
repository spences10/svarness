import type { ViewNode } from '@svarness/domain/harness-api';

export type ViewItem = {
	id: string;
	node: ViewNode;
	children: ViewItem[];
};

export function view_frame(root: ViewNode) {
	const controls: ViewItem[] = [];

	function visit(node: ViewNode, position: string): ViewItem {
		const id = node.id ?? position;
		const item: ViewItem = { id, node, children: [] };

		if (
			node.type === 'input' ||
			node.type === 'composer' ||
			node.type === 'button' ||
			node.type === 'scroll'
		)
			controls.push(item);

		if ('children' in node)
			item.children = node.children.map((child, i) =>
				visit(child, `${id}/${i}`),
			);

		return item;
	}

	return { root: visit(root, ''), controls };
}
