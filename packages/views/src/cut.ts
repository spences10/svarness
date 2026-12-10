import { parse, type AST } from 'svelte/compiler';
import { each_blocks, nested_count } from './plan.ts';
import { nested_cap, over, take, top_cap } from './runtime.ts';

// What a view's script returns: JSON.
export type ViewData =
	| null
	| boolean
	| number
	| string
	| ViewData[]
	| { [key: string]: ViewData };

type Expression = AST.EachBlock['expression'];

type Scope = {
	// {#each} item names.
	names: ReadonlyMap<string, ViewData>;
	// {#each} index names.
	indexes: ReadonlyMap<string, number>;
};

// An expression that is not a plain read of `data` or an {#each} name.
class Unsupported extends Error {}

// What a plain read gives: `data`, an {#each} name, member reads of those and
// `!`. Anything else throws Unsupported, so the answer is "not known", never a
// guess from running the template's expressions.
function read_data(
	node: Expression,
	data: ViewData,
	scope: Scope,
): ViewData | undefined {
	switch (node.type) {
		case 'Identifier': {
			if (node.name === 'data') return data;

			if (scope.names.has(node.name))
				return scope.names.get(node.name);

			const index = scope.indexes.get(node.name);

			if (index === undefined) throw new Unsupported();

			return index;
		}

		case 'Literal':
			// SAFETY: a validated template has no regular expression or BigInt literals.
			return node.value as ViewData;
		case 'ChainExpression':
			return read_data(node.expression, data, scope);
		case 'UnaryExpression':
			if (node.operator !== '!') throw new Unsupported();

			return !read_data(node.argument, data, scope);
		case 'MemberExpression': {
			const { object, property } = node;

			if (
				object.type === 'Super' ||
				property.type === 'PrivateIdentifier'
			)
				throw new Unsupported();
			const base = read_data(object, data, scope);

			let key: string;

			if (!node.computed && property.type === 'Identifier')
				key = property.name;
			else if (node.computed && property.type === 'Literal')
				key = `${property.value}`;
			else if (node.computed && property.type === 'Identifier')
				key = `${scope.indexes.get(property.name)}`;
			else throw new Unsupported();

			return Object.hasOwn(Object(base ?? {}), key)
				? Object(base)[key]
				: undefined;
		}

		default:
			throw new Unsupported();
	}
}

// Whether a view with this template and data would be cut when drawn: the
// template's {#if} and {#each} blocks run over the data with the caps the view
// itself uses (runtime.ts), and nothing is drawn. Only for a template
// validate_template accepted. A block whose list or condition is not a plain
// read of the data is skipped, so the answer can miss a cut but never invents
// one; the view cuts itself when drawn either way.
export function view_is_cut(
	template: string,
	data: ViewData,
): boolean {
	const root = parse(template, { modern: true });
	const blocks = each_blocks(root.fragment.nodes);
	const top = top_cap(blocks.filter((at) => at.depth === 0).length);
	const empty: Scope = { names: new Map(), indexes: new Map() };
	let cut = false;

	// What the top-level lists draw, counted once per list nested in them.
	const weight = blocks
		.filter((at) => at.depth === 0)
		.reduce((sum, { block }) => {
			try {
				const items = take(
					read_data(block.expression, data, empty),
					top,
				);

				return sum + nested_count(block) * items.length;
			} catch (error) {
				if (error instanceof Unsupported) return sum;

				throw error;
			}
		}, 0);

	function walk(
		nodes: readonly AST.Fragment['nodes'][number][] | undefined,
		scope: Scope,
		depth: number,
	) {
		for (const node of nodes ?? []) {
			try {
				step(node, scope, depth);
			} catch (error) {
				if (!(error instanceof Unsupported)) throw error;
			}
		}
	}

	function step(
		node: AST.Fragment['nodes'][number],
		scope: Scope,
		depth: number,
	) {
		if (node.type === 'IfBlock')
			walk(
				read_data(node.test, data, scope)
					? node.consequent.nodes
					: node.alternate?.nodes,
				scope,
				depth,
			);
		else if (node.type === 'EachBlock') {
			const list = read_data(node.expression, data, scope);
			const cap = depth === 0 ? top : nested_cap(weight);

			if (over(list, cap)) cut = true;

			take(list, cap).forEach((item, i) => {
				const names = new Map(scope.names);
				const indexes = new Map(scope.indexes);

				if (node.context?.type === 'Identifier')
					// SAFETY: the list was a ViewData array, so its items are ViewData.
					names.set(node.context.name, item as ViewData);

				if (node.index) indexes.set(node.index, i);
				walk(node.body.nodes, { names, indexes }, depth + 1);
			});
		} else if (node.type === 'Component')
			walk(node.fragment.nodes, scope, depth);
	}

	walk(root.fragment.nodes, empty, 0);

	return cut;
}
