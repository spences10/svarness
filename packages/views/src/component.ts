import { parse, type AST } from 'svelte/compiler';
import { each_blocks, view_shape, span } from './plan.ts';
import type { ViewShape } from './runtime.ts';
import { parse_checked, size_errors, type Node } from './validate.ts';

// After the template, so it reads `cut` once every list has been drawn.
const cut_note = '\n<Cut cut={__plan.cut} />\n';

// The fixed part of the script every view gets. Template names resolve to
// these imports; `data` is the only prop. The lines made from the template
// (__shape and __plan) go before the closing tag.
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

// A shape as JavaScript: each expression a function of `data` and the {#each}
// names around it, read as the template reads it.
function shape_source(shape: ViewShape<string>): string {
	const list = (nodes: ViewShape<string>) =>
		`[${nodes.map(one).join(', ')}]`;

	const one = (node: ViewShape<string>[number]): string =>
		'test' in node
			? `{ test: ${node.test}, yes: ${list(node.yes)}, no: ${list(node.no)} }`
			: `{ list: ${node.list}, body: ${list(node.body)}, fallback: ${list(node.fallback)} }`;

	return list(shape);
}

// The lines a template adds to the script: its shape, and the plan worked out
// from it and `data`. The plan is derived, so it follows `data` when that
// changes; nothing is kept between runs.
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

// A component for a validated template: the script, then the template with
// each {#each} expression wrapped in the list guard and its cap, then the
// note shown when a list was cut. Throws if the template is invalid, or if
// the result does not parse back to exactly that script plus a valid
// template.
export function component_source(template: string): string {
	const sized = size_errors(template);

	if (sized.length) throw new Error(sized.join(' '));
	const first = parse_checked(template, false);

	if (first.errors.length)
		throw new Error(`Invalid view template: ${first.errors[0]}`);
	const root = parse(template, { modern: true });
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
	// SAFETY: the parsed root is read structurally, as in validate.ts.
	const instance = second.root.instance as Node | undefined;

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
