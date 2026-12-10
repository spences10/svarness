import { parse, type AST } from 'svelte/compiler';
import { RenderBudget } from './runtime.ts';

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
// template's {#if} and {#each} blocks run against a RenderBudget, as the view
// itself does, and nothing is drawn. Only for a template validate_template
// accepted. A block whose list or condition is not a plain read of the data
// ends the count with "not cut"; the view still cuts itself when drawn.
export function view_is_cut(
	template: string,
	data: ViewData,
): boolean {
	const budget = new RenderBudget();

	function walk(
		nodes: readonly AST.Fragment['nodes'][number][] | undefined,
		scope: Scope,
	) {
		for (const node of nodes ?? []) {
			if (node.type === 'IfBlock')
				walk(
					read_data(node.test, data, scope)
						? node.consequent.nodes
						: node.alternate?.nodes,
					scope,
				);
			else if (node.type === 'EachBlock') {
				const items = budget.list(
					read_data(node.expression, data, scope),
				);

				items.forEach((item, i) => {
					const names = new Map(scope.names);
					const indexes = new Map(scope.indexes);

					if (node.context?.type === 'Identifier')
						// SAFETY: the list was a ViewData array, so its items are ViewData.
						names.set(node.context.name, item as ViewData);

					if (node.index) indexes.set(node.index, i);
					const inner = { names, indexes };
					walk(node.body.nodes, inner);
				});

				if (!items.length) walk(node.fallback?.nodes, scope);
			} else if (node.type === 'Component')
				walk(node.fragment.nodes, scope);
		}
	}

	try {
		walk(parse(template, { modern: true }).fragment.nodes, {
			names: new Map(),
			indexes: new Map(),
		});
	} catch (error) {
		if (!(error instanceof Unsupported)) throw error;

		return false;
	}

	return budget.cut;
}
