import type { AST } from 'svelte/compiler';
import { span } from './plan.ts';
import {
	check_expression,
	type ExpressionScope,
} from './validate-expression.ts';

export const max_template_depth = 32;

export const max_each_depth = 2;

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

type Content = 'block' | 'inline' | 'text' | 'none';

type ComponentCatalog = Record<
	string,
	{ content: Content; props: Props }
>;

export const view_components = {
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
} satisfies ComponentCatalog;

type ComponentName = keyof typeof view_components;

const is_component_name = (name: string): name is ComponentName =>
	Object.hasOwn(view_components, name);

const block_children = new Set([
	'Box',
	'Text',
	'Callout',
	'Chart',
	'Tree',
	'Progress',
]);

const inline_children = new Set(['Span', 'Link']);

const binding_name = /^[a-z][a-zA-Z0-9]{0,31}$/;

export type Walk = {
	errors: string[];
	wrapped: boolean;
	each_ranges: [start: number, end: number, depth: number][];
};

type FragmentContext = {
	content: Content;
	scope: ExpressionScope;
	depth: number;
	each_depth: number;
};

function check_each_expression(
	node: AST.EachBlock['expression'],
	{ scope, each_depth }: FragmentContext,
	walk: Walk,
) {
	if (!walk.wrapped) {
		walk.each_ranges.push([...span(node), each_depth]);

		return check_expression(node, scope, walk.errors);
	}

	if (
		node.type !== 'CallExpression' ||
		node.callee.type !== 'Identifier' ||
		node.callee.name !== '__list' ||
		node.arguments.length !== 2
	)
		return walk.errors.push('{#each} expression is not guarded.');
	check_expression(node.arguments[0], scope, walk.errors);
}

function check_attribute(
	component: ComponentName,
	attribute: AST.Component['attributes'][number],
	scope: ExpressionScope,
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
	const name = attribute.name;

	if (/^on/i.test(name))
		return fail(`event handler "${name}" is not allowed.`);

	if (!view_components[component].props.includes(name))
		return fail(
			`unknown prop "${name}". Allowed: ${view_components[component].props.join(', ')}.`,
		);
	const value = attribute.value;

	if (value === true) return;
	const parts = Array.isArray(value) ? value : [value];

	for (const part of parts) {
		const type = part.type;

		if (type === 'Text') continue;

		if (type !== 'ExpressionTag')
			return fail(`unexpected ${String(type)} in "${name}".`);
		check_expression(part.expression, scope, walk.errors);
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

function check_each(
	node: AST.EachBlock,
	context: FragmentContext,
	walk: Walk,
) {
	const { scope, each_depth } = context;

	if (each_depth >= max_each_depth)
		return walk.errors.push(
			`{#each} may be nested at most ${max_each_depth} deep.`,
		);
	check_each_expression(node.expression, context, walk);
	const names = new Set(scope.names);
	const indexes = new Set(scope.indexes);

	const bind = (name: string, index: boolean) => {
		if (!binding_name.test(name) || name === 'data')
			return walk.errors.push(
				`{#each} name "${name}" must be a lowercase identifier other than data.`,
			);
		names.add(name);

		if (index) indexes.add(name);
		else indexes.delete(name);
	};

	if (node.context) {
		if (node.context.type !== 'Identifier')
			return walk.errors.push(
				'{#each} destructuring is not allowed.',
			);
		bind(node.context.name, false);
	}

	if (node.index !== undefined && node.index !== null)
		bind(node.index, true);
	const inner = { names, indexes };

	if (node.key) check_expression(node.key, inner, walk.errors);
	check_fragment(
		node.body,
		{ ...context, scope: inner, each_depth: each_depth + 1 },
		walk,
	);
	check_fragment(node.fallback, context, walk);
}

function check_component(
	node: AST.Component,
	context: FragmentContext,
	walk: Walk,
) {
	const { content, scope } = context;
	const name = node.name;

	if (!is_component_name(name))
		return walk.errors.push(
			`<${name}> is not allowed. Use ${Object.keys(view_components).join(', ')}.`,
		);

	let allowed = false;

	if (content === 'block') allowed = block_children.has(name);
	else if (content === 'inline') allowed = inline_children.has(name);

	if (!allowed)
		return walk.errors.push(
			content === 'block'
				? `<${name}> must be inside <Text>.`
				: `<${name}> cannot be placed here.`,
		);

	for (const attribute of node.attributes)
		check_attribute(name, attribute, scope, walk);
	check_fragment(
		node.fragment,
		{ ...context, content: view_components[name].content },
		walk,
	);
}

export function check_fragment(
	fragment: AST.Fragment | null | undefined,
	context: FragmentContext,
	walk: Walk,
) {
	if (context.depth > max_template_depth)
		return walk.errors.push(
			`Nesting deeper than ${max_template_depth} levels is not allowed.`,
		);
	const child = { ...context, depth: context.depth + 1 };

	for (const node of fragment?.nodes ?? [])
		check_view_node(node, child, walk);
}

function check_view_node(
	node: AST.Fragment['nodes'][number],
	context: FragmentContext,
	walk: Walk,
) {
	const { content, scope } = context;

	const fail = (message: string) => {
		walk.errors.push(message);
	};

	switch (node.type) {
		case 'Text':
			if (
				(content === 'none' || content === 'block') &&
				node.data.trim()
			)
				fail(
					`Text "${node.data.trim().slice(0, 40)}" must be inside <Text>, <Span> or <Link>.`,
				);

			return;
		case 'ExpressionTag':
			if (content === 'none' || content === 'block')
				return fail(
					'{expression} must be inside <Text>, <Span> or <Link>.',
				);
			check_expression(node.expression, scope, walk.errors);

			return;
		case 'IfBlock':
			check_expression(node.test, scope, walk.errors);
			check_fragment(node.consequent, context, walk);
			check_fragment(node.alternate, context, walk);

			return;
		case 'EachBlock':
			return check_each(node, context, walk);
		case 'Component':
			return check_component(node, context, walk);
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
				'name' in node && node.name
					? `<${node.name}> is not allowed.`
					: `${node.type} is not allowed.`,
			);
	}
}
