import { parse, type AST } from 'svelte/compiler';
import { view_shape } from './plan.ts';
import { plan_view, type Read, type ViewData } from './runtime.ts';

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
// template's shape is planned over the data with the same walk the view runs
// (plan_view in runtime.ts), reading expressions here without running them.
// Only for a template validate_template accepted. A block whose list or
// condition is not a plain read of the data is left out, so the answer can
// miss a cut but never invents one.
export function view_is_cut(
	template: string,
	data: ViewData,
): boolean {
	const shape = view_shape(
		parse(template, { modern: true }).fragment.nodes,
		(expression, names): Read =>
			(_data, ...values) => {
				const scope = {
					names: new Map<string, ViewData>(),
					indexes: new Map<string, number>(),
				};

				for (let i = 0; i < values.length; i += 2) {
					scope.names.set(names[i], values[i]);
					// SAFETY: an {#each} index is always a number.
					scope.indexes.set(names[i + 1], values[i + 1] as number);
				}

				return read_data(expression, data, scope);
			},
	);

	return plan_view(shape, data).cut;
}
