import type { AST } from 'svelte/compiler';
import type { ViewShape } from './runtime.ts';

type Child = AST.Fragment['nodes'][number];

export function view_shape<R>(
	nodes: readonly Child[] | undefined,
	read: (
		expression: AST.EachBlock['expression'],
		names: string[],
	) => R,
	names: string[] = [],
): ViewShape<R> {
	const shape: ViewShape<R> = [];

	const again = (inner: readonly Child[] | undefined) =>
		view_shape(inner, read, names);

	for (const node of nodes ?? []) {
		if (node.type === 'IfBlock')
			shape.push({
				test: read(node.test, names),
				yes: again(node.consequent.nodes),
				no: again(node.alternate?.nodes),
			});
		else if (node.type === 'EachBlock') {
			const level = names.length / 2;

			const inner = [
				...names,
				node.context?.type === 'Identifier'
					? node.context.name
					: `__item${level}`,
				node.index ?? `__index${level}`,
			];

			shape.push({
				list: read(node.expression, names),
				body: view_shape(node.body.nodes, read, inner),
				fallback: again(node.fallback?.nodes),
			});
		} else if (node.type === 'Component')
			shape.push(...again(node.fragment.nodes));
	}

	return shape;
}

export function span(
	node: AST.EachBlock['expression'],
): [number, number] {
	if (!('start' in node && 'end' in node))
		throw new Error('A parsed expression has no position.');

	return [Number(node.start), Number(node.end)];
}
