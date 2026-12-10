import type { AST } from 'svelte/compiler';
import type { ViewShape } from './runtime.ts';

type Child = AST.Fragment['nodes'][number];

// An {#each} and how deep it sits: 0 for a top-level one, 1 inside another.
export type EachAt = { block: AST.EachBlock; depth: number };

// Every {#each} under `nodes`, whichever {#if} branch it is in.
export function each_blocks(
	nodes: readonly Child[] | undefined,
	depth = 0,
): EachAt[] {
	const found: EachAt[] = [];

	for (const node of nodes ?? []) {
		if (node.type === 'IfBlock')
			found.push(
				...each_blocks(node.consequent.nodes, depth),
				...each_blocks(node.alternate?.nodes, depth),
			);
		else if (node.type === 'EachBlock')
			found.push(
				{ block: node, depth },
				...each_blocks(node.body.nodes, depth + 1),
				...each_blocks(node.fallback?.nodes, depth),
			);
		else if (node.type === 'Component')
			found.push(...each_blocks(node.fragment.nodes, depth));
	}

	return found;
}

// The template's {#if} and {#each} blocks as a ViewShape, the one walk both the
// compiled view and the model's estimate run (plan_view in runtime.ts).
// `read` makes the reader for an expression; `names` are the parameters it
// takes after `data`: an item and an index for each enclosing {#each}.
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

// Where an expression sits in the template. Svelte gives every node it parses
// a start and an end; estree's types leave them out.
export function span(
	node: AST.EachBlock['expression'],
): [number, number] {
	if (!('start' in node && 'end' in node))
		throw new Error('A parsed expression has no position.');

	return [Number(node.start), Number(node.end)];
}
