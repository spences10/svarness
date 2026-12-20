import type { AST } from 'svelte/compiler';

export const max_pad = 200;

export const view_methods = new Set([
	'toFixed',
	'toUpperCase',
	'toLowerCase',
	'trim',
	'slice',
	'join',
	'includes',
	'startsWith',
	'endsWith',
	'padStart',
	'padEnd',
	'at',
]);

const forbidden_names = new Set([
	'constructor',
	'__proto__',
	'prototype',
	'__defineGetter__',
	'__defineSetter__',
	'__lookupGetter__',
	'__lookupSetter__',
	'caller',
	'callee',
	'arguments',
]);

const forbidden_name = (name: string) =>
	forbidden_names.has(name) || name.startsWith('__');

const binary_operators = new Set([
	'==',
	'!=',
	'===',
	'!==',
	'<',
	'<=',
	'>',
	'>=',
	'+',
	'-',
	'*',
	'/',
	'%',
	'**',
	'&',
	'|',
	'^',
	'<<',
	'>>',
	'>>>',
]);

const unary_operators = new Set(['!', '-', '+', '~', 'typeof']);
const logical_operators = new Set(['&&', '||', '??']);

export type ExpressionScope = {
	names: ReadonlySet<string>;
	indexes: ReadonlySet<string>;
};

export function check_expression(
	node: AST.SvelteNode | null | undefined,
	scope: ExpressionScope,
	errors: string[],
): void {
	const fail = (message: string) => {
		errors.push(message);
	};

	if (!node) return fail('Missing expression.');

	const check = (child: AST.SvelteNode) =>
		check_expression(child, scope, errors);

	switch (node.type) {
		case 'Identifier':
			if (node.name !== 'data' && !scope.names.has(node.name))
				fail(
					`Unknown name "${node.name}": expressions may only use data and names bound by {#each}.`,
				);

			return;
		case 'Literal':
			if ('regex' in node || 'bigint' in node)
				fail(
					'Regular expression and BigInt literals are not allowed.',
				);

			return;
		case 'TemplateLiteral':
			for (const expression of node.expressions) check(expression);

			return;
		case 'MemberExpression':
			check_member_access(node, scope, errors);

			return;
		case 'ChainExpression':
			check(node.expression);

			return;
		case 'BinaryExpression':
			if (!binary_operators.has(node.operator))
				return fail(`Operator "${node.operator}" is not allowed.`);
			check(node.left);
			check(node.right);

			return;
		case 'LogicalExpression':
			if (!logical_operators.has(node.operator))
				return fail(`Operator "${node.operator}" is not allowed.`);
			check(node.left);
			check(node.right);

			return;
		case 'ConditionalExpression':
			check(node.test);
			check(node.consequent);
			check(node.alternate);

			return;
		case 'UnaryExpression':
			if (!unary_operators.has(node.operator))
				return fail(`Operator "${node.operator}" is not allowed.`);
			check(node.argument);

			return;
		case 'ArrayExpression':
			for (const element of node.elements) {
				if (!element || element.type === 'SpreadElement')
					return fail('Array holes and spread are not allowed.');
				check(element);
			}

			return;
		case 'ObjectExpression':
			check_object(node, scope, errors);

			return;
		case 'CallExpression':
			check_call(node, scope, errors);

			return;
		default:
			fail(`${node.type} is not allowed in a view expression.`);
	}
}

function check_object(
	node: Extract<AST.SvelteNode, { type: 'ObjectExpression' }>,
	scope: ExpressionScope,
	errors: string[],
) {
	for (const property of node.properties) {
		if (
			property.type !== 'Property' ||
			property.kind !== 'init' ||
			property.method ||
			property.computed
		)
			return errors.push(
				'Objects may only have plain key: value properties.',
			);

		let key: string | undefined;

		if (property.key.type === 'Identifier') key = property.key.name;
		else if (property.key.type === 'Literal')
			key = String(property.key.value);

		if (key === undefined || forbidden_name(key))
			return errors.push(`Property name "${key}" is not allowed.`);
		check_expression(property.value, scope, errors);
	}
}

function check_member_access(
	node: Extract<AST.SvelteNode, { type: 'MemberExpression' }>,
	scope: ExpressionScope,
	errors: string[],
) {
	const property = node.property;

	if (!node.computed) {
		if (property.type !== 'Identifier')
			return errors.push('Private fields are not allowed.');

		if (forbidden_name(property.name))
			return errors.push(
				`Property "${property.name}" is not allowed.`,
			);
	} else if (property.type === 'Literal') {
		if (
			typeof property.value === 'string'
				? forbidden_name(property.value)
				: typeof property.value !== 'number'
		)
			return errors.push(
				`Property ${JSON.stringify(String(property.value))} is not allowed.`,
			);
	} else if (
		property.type !== 'Identifier' ||
		!scope.indexes.has(property.name)
	)
		return errors.push(
			'Computed access must use a literal or an {#each} index, as in rows[0] or rows[i].',
		);
	check_expression(node.object, scope, errors);
}

function check_call(
	node: Extract<AST.SvelteNode, { type: 'CallExpression' }>,
	scope: ExpressionScope,
	errors: string[],
) {
	const callee = node.callee;

	if (
		callee.type !== 'MemberExpression' ||
		callee.computed ||
		callee.property.type !== 'Identifier' ||
		!view_methods.has(callee.property.name)
	)
		return errors.push(
			`Only these methods may be called: ${[...view_methods].join(', ')}.`,
		);
	const method = callee.property.name;

	if (method === 'padStart' || method === 'padEnd') {
		const width = node.arguments[0];

		if (
			!width ||
			width.type !== 'Literal' ||
			typeof width.value !== 'number' ||
			width.value > max_pad
		)
			return errors.push(
				`${method} needs a number literal width of at most ${max_pad}.`,
			);
	}

	if (method === 'join') {
		const separator = node.arguments[0];

		if (
			node.arguments.length > 1 ||
			(separator &&
				(separator.type !== 'Literal' ||
					typeof separator.value !== 'string' ||
					separator.value.length > 16))
		)
			return errors.push(
				'join takes no argument or a string literal of at most 16 characters.',
			);
	}

	for (const argument of node.arguments) {
		if (argument.type === 'SpreadElement')
			return errors.push('Spread arguments are not allowed.');
		check_expression(argument, scope, errors);
	}

	check_expression(callee.object, scope, errors);
}
