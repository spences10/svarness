import ts from 'typescript6';
import type { MarkupNode, ParsedSource } from './source.ts';

export const nested_ternary_message =
	'A ternary is one either/or. For more branches use if/return in a function or $derived.by, {#if} blocks in markup, or a lookup object keyed by one value.';

const markup_wrappers = new Set([
	'ParenthesizedExpression',
	'TSAsExpression',
	'TSTypeAssertion',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
]);

type TernaryNode = ts.Node | MarkupNode;

type Chain = { line: number };

/**
 * Both trees are parent-first. Only parentheses and type wrappers carry
 * a ternary chain into their child. Report the outermost line once per
 * chain, even if both branches nest or two chains share a line.
 */
export function nested_ternary_lines({
	scripts,
	markup,
}: ParsedSource) {
	const chains = new Map<TernaryNode, Chain | undefined>();
	const nested = new Set<Chain>();

	function conditional(
		node: TernaryNode,
		parent: TernaryNode,
		line: number,
	) {
		const outer = chains.get(parent);

		if (outer) nested.add(outer);
		chains.set(node, outer ?? { line });
	}

	for (const { nodes, line_of } of scripts) {
		for (const node of nodes) {
			if (ts.isConditionalExpression(node))
				conditional(node, node.parent, line_of(node));
			else if (
				ts.isParenthesizedExpression(node) ||
				ts.isAssertionExpression(node) ||
				ts.isSatisfiesExpression(node) ||
				ts.isNonNullExpression(node)
			)
				chains.set(node, chains.get(node.parent));
		}
	}

	for (const { node, parent, line } of markup) {
		if (node.type === 'ConditionalExpression')
			conditional(node, parent, line);
		else if (markup_wrappers.has(node.type))
			chains.set(node, chains.get(parent));
	}

	return [...nested].map(({ line }) => line).sort((a, b) => a - b);
}
