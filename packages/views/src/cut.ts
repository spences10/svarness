import { parse, type AST } from 'svelte/compiler';
import { view_shape } from './plan.ts';
import { plan_view, type Read, type ViewData } from './runtime.ts';

type Expression = AST.EachBlock['expression'];

type Scope = {
	names: ReadonlyMap<string, ViewData>;
	indexes: ReadonlyMap<string, number>;
};

class Unsupported extends Error {}

function check_index(value: ViewData): asserts value is number {
	if (!Number.isSafeInteger(value)) throw new Unsupported();
}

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
			if ('regex' in node || 'bigint' in node)
				throw new Unsupported();

			return node.value;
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
					const index = values[i + 1];
					check_index(index);
					scope.names.set(names[i], values[i]);
					scope.indexes.set(names[i + 1], index);
				}

				return read_data(expression, data, scope);
			},
	);

	return plan_view(shape, data).cut;
}
