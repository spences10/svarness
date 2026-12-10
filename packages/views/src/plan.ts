import type { AST } from 'svelte/compiler';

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

// How many {#each} blocks sit inside this top-level one.
export const nested_count = (block: AST.EachBlock) =>
	each_blocks(block.body.nodes, 1).length;

// Where an expression sits in the template. Svelte gives every node it parses
// a start and an end; estree's types leave them out.
export function span(
	node: AST.EachBlock['expression'],
): [number, number] {
	if (!('start' in node && 'end' in node))
		throw new Error('A parsed expression has no position.');

	return [Number(node.start), Number(node.end)];
}
