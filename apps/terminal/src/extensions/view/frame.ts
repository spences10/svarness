import type {
	ViewAction,
	ViewNode,
} from '@svarness/domain/harness-api';

export type ViewItem = {
	id: string;
	node: ViewNode;
	press?: ViewAction;
	hidden_by?: string;
	children: ViewItem[];
};

export function view_frame(root: ViewNode) {
	const controls: ViewItem[] = [];
	const collapsed = new Map<string, string>();

	function visit(
		node: ViewNode,
		position: string,
		hidden_by?: string,
	): ViewItem {
		const id = node.id ?? position;
		const item: ViewItem = { id, node, hidden_by, children: [] };

		if (node.type === 'button') item.press = node.on_press;

		if (node.type === 'section')
			item.press = () => node.on_toggle(!node.open);

		// Closing rows can still be visible during the animation, but the
		// visible header immediately takes their place in keyboard navigation.
		if (hidden_by !== undefined) collapsed.set(id, hidden_by);
		else if (
			item.press ||
			node.type === 'input' ||
			node.type === 'composer' ||
			node.type === 'scroll'
		)
			controls.push(item);

		if ('children' in node) {
			const parent =
				hidden_by ??
				(node.type === 'section' && !node.open ? id : undefined);

			item.children = node.children.map((child, i) =>
				visit(child, `${id}/${i}`, parent),
			);
		}

		return item;
	}

	return { root: visit(root, ''), controls, collapsed };
}
