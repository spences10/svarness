import { parse } from 'svelte/compiler';

// A view template is a small Svelte fragment that only lays out data. It is
// validated against an allowlist before it is compiled, so rendering it can
// only read `data` and call a few pure string/number/array methods.

export const max_template_bytes = 8 * 1024;
export const max_template_depth = 32;

// {#each} inside {#each} inside {#each} is refused.
export const max_each_depth = 2;

// Largest width padStart/padEnd may pad to.
export const max_pad = 200;

type Props = readonly string[];

const box_props: Props = [
	'flexDirection',
	'gap',
	'padding',
	'paddingX',
	'paddingY',
	'paddingLeft',
	'margin',
	'marginTop',
	'border',
	'borderColor',
	'backgroundColor',
	'width',
	'height',
	'flexGrow',
	'flexShrink',
];

const style_props: Props = ['fg', 'bg', 'bold', 'italic'];

// Each component a template may use, what it may contain and its props.
// block: Box and components; inline: text, Span and Link; text: text only;
// none: no children.
type Content = 'block' | 'inline' | 'text' | 'none';

export const view_components: Record<
	string,
	{ content: Content; props: Props }
> = {
	Box: { content: 'block', props: box_props },
	Text: {
		content: 'inline',
		props: [...style_props, 'pre', 'content'],
	},
	Span: { content: 'text', props: style_props },
	Link: { content: 'text', props: ['href', 'fg'] },
	Callout: { content: 'none', props: ['kind', 'title', 'text'] },
	Chart: { content: 'none', props: ['title', 'type', 'rows'] },
	Tree: { content: 'none', props: ['title', 'paths'] },
	Progress: { content: 'none', props: ['value', 'max', 'label'] },
};

const block_children = new Set([
	'Box',
	'Text',
	'Callout',
	'Chart',
	'Tree',
	'Progress',
]);

const inline_children = new Set(['Span', 'Link']);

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

// Names an {#each} may bind: plain lowercase identifiers, never `data`.
const binding_name = /^[a-z][a-zA-Z0-9]{0,31}$/;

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

export type Validation =
	| { ok: true }
	| { ok: false; errors: string[] };

// Estree and Svelte template nodes, read structurally.
type Node = { type: string; start: number; end: number } & Record<
	string,
	any
>;

type Scope = {
	// Names bound by enclosing {#each} blocks.
	names: ReadonlySet<string>;
	// Of those, the index names: always numbers, so `xs[i]` is safe.
	indexes: ReadonlySet<string>;
};

type Walk = {
	errors: string[];
	// Compiled form: every {#each} expression is wrapped in `__list(...)`.
	wrapped: boolean;
	// Byte ranges of each {#each} expression, for wrapping.
	each_ranges: [number, number][];
};

function check_expression(
	node: Node | null | undefined,
	scope: Scope,
	walk: Walk,
): void {
	const fail = (message: string) => {
		walk.errors.push(message);
	};

	if (!node) return fail('Missing expression.');
	const check = (child: Node) => check_expression(child, scope, walk);

	switch (node.type) {
		case 'Identifier':
			if (node.name !== 'data' && !scope.names.has(node.name))
				fail(
					`Unknown name "${node.name}": expressions may only use data and names bound by {#each}.`,
				);

			return;
		case 'Literal':
			if (node.regex || node.bigint !== undefined)
				fail(
					'Regular expression and BigInt literals are not allowed.',
				);

			return;
		case 'TemplateLiteral':
			for (const expression of node.expressions) check(expression);

			return;
		case 'MemberExpression':
			check_member(node, scope, walk);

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
			for (const property of node.properties) {
				if (
					property.type !== 'Property' ||
					property.kind !== 'init' ||
					property.method ||
					property.computed
				)
					return fail(
						'Objects may only have plain key: value properties.',
					);

				let key: string | undefined;

				if (property.key.type === 'Identifier')
					key = property.key.name;
				else if (property.key.type === 'Literal')
					key = String(property.key.value);

				if (key === undefined || forbidden_name(key))
					return fail(`Property name "${key}" is not allowed.`);
				check(property.value);
			}

			return;
		case 'CallExpression':
			check_call(node, scope, walk);

			return;
		default:
			fail(`${node.type} is not allowed in a view expression.`);
	}
}

function check_member(node: Node, scope: Scope, walk: Walk) {
	const property = node.property as Node;

	if (!node.computed) {
		if (property.type !== 'Identifier')
			return walk.errors.push('Private fields are not allowed.');

		if (forbidden_name(property.name))
			return walk.errors.push(
				`Property "${property.name}" is not allowed.`,
			);
	} else if (property.type === 'Literal') {
		if (
			typeof property.value === 'string'
				? forbidden_name(property.value)
				: typeof property.value !== 'number'
		)
			return walk.errors.push(
				`Property ${JSON.stringify(String(property.value))} is not allowed.`,
			);
	} else if (
		property.type !== 'Identifier' ||
		!scope.indexes.has(property.name)
	)
		return walk.errors.push(
			'Computed access must use a literal or an {#each} index, as in rows[0] or rows[i].',
		);
	check_expression(node.object, scope, walk);
}

function check_call(node: Node, scope: Scope, walk: Walk) {
	const callee = node.callee as Node;

	if (
		callee.type !== 'MemberExpression' ||
		callee.computed ||
		callee.property.type !== 'Identifier' ||
		!view_methods.has(callee.property.name)
	)
		return walk.errors.push(
			`Only these methods may be called: ${[...view_methods].join(', ')}.`,
		);
	const method = callee.property.name as string;

	if (method === 'padStart' || method === 'padEnd') {
		const width = node.arguments[0] as Node | undefined;

		if (
			!width ||
			width.type !== 'Literal' ||
			typeof width.value !== 'number' ||
			width.value > max_pad
		)
			return walk.errors.push(
				`${method} needs a number literal width of at most ${max_pad}.`,
			);
	}

	// A separator from data could multiply its size by the list length.
	if (method === 'join') {
		const separator = node.arguments[0] as Node | undefined;

		if (
			node.arguments.length > 1 ||
			(separator &&
				(separator.type !== 'Literal' ||
					typeof separator.value !== 'string' ||
					separator.value.length > 16))
		)
			return walk.errors.push(
				'join takes no argument or a string literal of at most 16 characters.',
			);
	}

	for (const argument of node.arguments as Node[]) {
		if (argument.type === 'SpreadElement')
			return walk.errors.push('Spread arguments are not allowed.');
		check_expression(argument, scope, walk);
	}

	check_expression(callee.object, scope, walk);
}

// In compiled form an {#each} expression must be exactly `__list(<expr>)`.
function check_each_expression(node: Node, scope: Scope, walk: Walk) {
	if (!walk.wrapped) {
		walk.each_ranges.push([node.start, node.end]);

		return check_expression(node, scope, walk);
	}

	if (
		node.type !== 'CallExpression' ||
		node.callee.type !== 'Identifier' ||
		node.callee.name !== '__list' ||
		node.arguments.length !== 1
	)
		return walk.errors.push('{#each} expression is not guarded.');
	check_expression(node.arguments[0], scope, walk);
}

function check_attribute(
	component: string,
	attribute: Node,
	scope: Scope,
	walk: Walk,
) {
	const fail = (message: string) => {
		walk.errors.push(`<${component}>: ${message}`);
	};

	if (attribute.type === 'SpreadAttribute')
		return fail('spread attributes are not allowed.');

	if (attribute.type === 'AttachTag')
		return fail('{@attach} is not allowed.');

	if (attribute.type !== 'Attribute')
		return fail(
			`directives such as ${attribute.type.replace(/Directive$/, '').toLowerCase()}: are not allowed.`,
		);
	const name = attribute.name as string;

	if (/^on/i.test(name))
		return fail(`event handler "${name}" is not allowed.`);

	if (!view_components[component].props.includes(name))
		return fail(
			`unknown prop "${name}". Allowed: ${view_components[component].props.join(', ')}.`,
		);
	const value = attribute.value as true | Node | Node[];

	if (value === true) return;
	const parts = Array.isArray(value) ? value : [value];

	for (const part of parts) {
		if (part.type === 'Text') continue;

		if (part.type !== 'ExpressionTag')
			return fail(`unexpected ${part.type} in "${name}".`);
		check_expression(part.expression, scope, walk);
	}

	if (
		component === 'Link' &&
		name === 'href' &&
		parts.every((part) => part.type === 'Text')
	) {
		const href = parts.map((part) => part.data).join('');

		if (!/^https?:\/\/\S+$/i.test(href))
			fail('href must be an http(s) URL.');
	}
}

const blank = (node: Node) =>
	node.type === 'Text' && !String(node.data).trim();

function check_fragment(
	nodes: readonly Node[],
	content: Content,
	scope: Scope,
	walk: Walk,
	depth: number,
	each_depth: number,
) {
	if (depth > max_template_depth)
		return walk.errors.push(
			`Nesting deeper than ${max_template_depth} levels is not allowed.`,
		);

	for (const node of nodes)
		check_node(node, content, scope, walk, depth, each_depth);
}

function check_node(
	node: Node,
	content: Content,
	scope: Scope,
	walk: Walk,
	depth: number,
	each_depth: number,
) {
	const fail = (message: string) => {
		walk.errors.push(message);
	};

	const fragment = (
		nodes: readonly Node[] | undefined,
		inner: Scope = scope,
		each = each_depth,
	) =>
		check_fragment(
			nodes ?? [],
			content,
			inner,
			walk,
			depth + 1,
			each,
		);

	switch (node.type) {
		case 'Text':
			if ((content === 'none' || content === 'block') && !blank(node))
				fail(
					`Text "${String(node.data).trim().slice(0, 40)}" must be inside <Text>, <Span> or <Link>.`,
				);

			return;
		case 'ExpressionTag':
			if (content === 'none' || content === 'block')
				return fail(
					'{expression} must be inside <Text>, <Span> or <Link>.',
				);
			check_expression(node.expression, scope, walk);

			return;
		case 'IfBlock':
			check_expression(node.test, scope, walk);
			fragment(node.consequent?.nodes);
			fragment(node.alternate?.nodes);

			return;
		case 'EachBlock': {
			if (each_depth >= max_each_depth)
				return fail(
					`{#each} may be nested at most ${max_each_depth} deep.`,
				);
			check_each_expression(node.expression, scope, walk);
			const names = new Set(scope.names);
			const indexes = new Set(scope.indexes);

			const bind = (name: string, index: boolean) => {
				if (!binding_name.test(name) || name === 'data')
					return fail(
						`{#each} name "${name}" must be a lowercase identifier other than data.`,
					);
				names.add(name);

				if (index) indexes.add(name);
				else indexes.delete(name);
			};

			if (node.context) {
				if (node.context.type !== 'Identifier')
					return fail('{#each} destructuring is not allowed.');
				bind(node.context.name, false);
			}

			if (node.index !== undefined && node.index !== null)
				bind(node.index, true);
			const inner = { names, indexes };

			if (node.key) check_expression(node.key, inner, walk);
			fragment(node.body?.nodes, inner, each_depth + 1);
			fragment(node.fallback?.nodes);

			return;
		}

		case 'Component': {
			const name = node.name as string;

			const spec = Object.hasOwn(view_components, name)
				? view_components[name]
				: undefined;

			if (!spec)
				return fail(
					`<${name}> is not allowed. Use ${Object.keys(view_components).join(', ')}.`,
				);

			let allowed = false;

			if (content === 'block') allowed = block_children.has(name);
			else if (content === 'inline')
				allowed = inline_children.has(name);

			if (!allowed)
				return fail(
					content === 'block'
						? `<${name}> must be inside <Text>.`
						: `<${name}> cannot be placed here.`,
				);

			for (const attribute of node.attributes)
				check_attribute(name, attribute, scope, walk);
			check_fragment(
				node.fragment?.nodes ?? [],
				spec.content,
				scope,
				walk,
				depth + 1,
				each_depth,
			);

			return;
		}

		case 'RegularElement':
			return fail(
				`<${node.name}> is not allowed; use ${Object.keys(view_components).join(', ')}.`,
			);
		case 'HtmlTag':
			return fail('{@html} is not allowed.');
		case 'RenderTag':
			return fail('{@render} is not allowed.');
		case 'ConstTag':
			return fail('{@const} is not allowed.');
		case 'DebugTag':
			return fail('{@debug} is not allowed.');
		case 'AttachTag':
			return fail('{@attach} is not allowed.');
		case 'AwaitBlock':
			return fail('{#await} is not allowed.');
		case 'KeyBlock':
			return fail('{#key} is not allowed.');
		case 'SnippetBlock':
			return fail('{#snippet} is not allowed.');
		case 'Comment':
			return fail('HTML comments are not allowed.');
		default:
			return fail(
				node.name
					? `<${node.name}> is not allowed.`
					: `${node.type} is not allowed.`,
			);
	}
}

type Parsed = {
	root: Node;
	errors: string[];
	each_ranges: [number, number][];
};

function parse_checked(source: string, wrapped: boolean): Parsed {
	const walk: Walk = { errors: [], wrapped, each_ranges: [] };
	let root: Node;

	try {
		root = parse(source, { modern: true }) as unknown as Node;
	} catch (error) {
		const message =
			error instanceof Error ? error.message.split('\n')[0] : '';

		return {
			root: { type: 'Root', start: 0, end: 0 },
			errors: [`Template does not parse: ${message}`],
			each_ranges: [],
		};
	}

	if (!wrapped && root.instance)
		walk.errors.push('<script> is not allowed.');

	if (root.module)
		walk.errors.push('<script module> is not allowed.');

	if (root.css) walk.errors.push('<style> is not allowed.');

	if (root.options)
		walk.errors.push('<svelte:options> is not allowed.');
	check_fragment(
		root.fragment?.nodes ?? [],
		'block',
		{ names: new Set(), indexes: new Set() },
		walk,
		0,
		0,
	);

	return { root, errors: walk.errors, each_ranges: walk.each_ranges };
}

function size_errors(source: unknown): string[] {
	if (typeof source !== 'string')
		return ['Template must be a string.'];

	if (new TextEncoder().encode(source).length > max_template_bytes)
		return [`Template is larger than ${max_template_bytes} bytes.`];

	if (source.includes('\0'))
		return ['Template contains a NUL character.'];

	return [];
}

// Whether `source` is a template a view may render.
export function validate_template(source: string): Validation {
	const sized = size_errors(source);

	if (sized.length) return { ok: false, errors: sized };
	const { errors } = parse_checked(source, false);

	return errors.length
		? { ok: false, errors: [...new Set(errors)].slice(0, 20) }
		: { ok: true };
}

// The fixed script every view gets. Template names resolve to these imports;
// `data` is the only prop.
const view_script = [
	'<script>',
	"\timport { get_primitives } from '@svarness/ui';",
	"\timport Callout from '@svarness/ui/view-callout.svelte';",
	"\timport Chart from '@svarness/ui/view-chart.svelte';",
	"\timport Tree from '@svarness/ui/view-tree.svelte';",
	"\timport Progress from '@svarness/ui/view-progress.svelte';",
	"\timport Link from '@svarness/ui/view-link.svelte';",
	"\timport { list as __list } from '@svarness/views/runtime';",
	'\tlet { data } = $props();',
	'\tconst { Box, Text, Span } = get_primitives();',
	'</script>',
	'',
].join('\n');

// A component for a validated template: the fixed script, then the template
// with each {#each} expression wrapped in the list guard. Throws if the
// template is invalid, or if the result does not parse back to exactly that
// script plus a valid template.
export function component_source(template: string): string {
	const sized = size_errors(template);

	if (sized.length) throw new Error(sized.join(' '));
	const first = parse_checked(template, false);

	if (first.errors.length)
		throw new Error(`Invalid view template: ${first.errors[0]}`);
	let body = template;

	for (const [start, end] of [...first.each_ranges].sort(
		(a, b) => b[0] - a[0],
	))
		body = `${body.slice(0, start)}__list(${body.slice(start, end)})${body.slice(end)}`;
	const source = view_script + body;
	const second = parse_checked(source, true);
	const script = second.root.instance as Node | undefined;

	if (
		second.errors.length ||
		!script ||
		script.start !== 0 ||
		source.slice(0, script.end) + '\n' !== view_script ||
		source.slice(view_script.length) !== body
	)
		throw new Error('Invalid view template: wrapping failed.');

	return source;
}
