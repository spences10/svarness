import type { AST } from 'svelte/compiler';
import { each_blocks, view_shape, span } from './plan.ts';
import type { ViewShape } from './runtime.ts';
import { parse_checked, size_errors } from './validate.ts';

const cut_note = '\n<Cut cut={__plan.cut} />\n';

const script_head = [
	'<script>',
	"\timport { get_primitives } from '@svarness/ui';",
	"\timport Callout from '@svarness/ui/view-callout.svelte';",
	"\timport Chart from '@svarness/ui/view-chart.svelte';",
	"\timport Tree from '@svarness/ui/view-tree.svelte';",
	"\timport Progress from '@svarness/ui/view-progress.svelte';",
	"\timport Link from '@svarness/ui/view-link.svelte';",
	"\timport Cut from '@svarness/ui/view-cut.svelte';",
	"\timport * as __runtime from '@svarness/views/runtime';",
	'\tconst { plan_view: __plan_view, take: __list } = __runtime;',
	'\tlet { data } = $props();',
	'\tconst { Box, Text, Span } = get_primitives();',
];

const source_of = (
	template: string,
	node: AST.EachBlock['expression'],
) => template.slice(...span(node));

function shape_source(shape: ViewShape<string>): string {
	const list = (nodes: ViewShape<string>) =>
		`[${nodes.map(one).join(', ')}]`;

	const one = (node: ViewShape<string>[number]): string =>
		'test' in node
			? `{ test: ${node.test}, yes: ${list(node.yes)}, no: ${list(node.no)} }`
			: `{ list: ${node.list}, body: ${list(node.body)}, fallback: ${list(node.fallback)} }`;

	return list(shape);
}

function view_script_lines(
	template: string,
	root: AST.Root,
): string[] {
	const shape = view_shape(
		root.fragment.nodes,
		(expression, names) =>
			`(${['data', ...names].join(', ')}) => (${source_of(template, expression)})`,
	);

	return [
		`\tconst __shape = ${shape_source(shape)};`,
		'\tconst __plan = $derived(__plan_view(__shape, data));',
	];
}

const script_of = (lines: string[]) =>
	[...script_head, ...lines, '</script>', ''].join('\n');

export function component_source(template: string): string {
	const sized = size_errors(template);

	if (sized.length) throw new Error(sized.join(' '));
	const { root, errors } = parse_checked(template, false);

	if (errors.length || !root)
		throw new Error(`Invalid view template: ${errors[0]}`);
	const blocks = each_blocks(root.fragment.nodes);
	let body = template;

	for (const { block, depth } of [...blocks].sort(
		(a, b) =>
			span(b.block.expression)[0] - span(a.block.expression)[0],
	)) {
		const [start, end] = span(block.expression);
		body = `${body.slice(0, start)}__list(${body.slice(start, end)}, ${depth === 0 ? '__plan.top' : '__plan.nested'})${body.slice(end)}`;
	}

	const script = script_of(view_script_lines(template, root));
	const source = script + body;
	const second = parse_checked(source, true);
	const instance = second.root?.instance;

	if (
		second.errors.length ||
		!instance ||
		instance.start !== 0 ||
		source.slice(0, instance.end) + '\n' !== script ||
		source.slice(script.length) !== body
	)
		throw new Error('Invalid view template: wrapping failed.');

	return source + cut_note;
}
