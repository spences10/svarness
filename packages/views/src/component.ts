import { parse, type AST } from 'svelte/compiler';
import { each_blocks, nested_count, span } from './plan.ts';
import { top_cap } from './runtime.ts';
import { parse_checked, size_errors, type Node } from './validate.ts';

type Child = AST.Fragment['nodes'][number];

// After the template, so it reads `cut` once every list has been drawn.
const cut_note = '\n<Cut cut={__cut} />\n';

// The fixed part of the script every view gets. Template names resolve to
// these imports; `data` is the only prop. The lines made from the template
// (__cap and __cut) go before the closing tag.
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
	'\tconst { nested_cap: __nested_cap, over: __over } = __runtime;',
	'\tconst __list = __runtime.take;',
	'\tlet { data } = $props();',
	'\tconst { Box, Text, Span } = get_primitives();',
];

// How many items the {#each} blocks of a template may draw, as numbers worked
// out from the template. A top-level block draws up to `top` items. The nested
// ones share `__cap`, which the view recomputes from its current data.
function caps(root: AST.Root) {
	const blocks = each_blocks(root.fragment.nodes);

	return {
		blocks,
		top: top_cap(blocks.filter((at) => at.depth === 0).length),
	};
}

const source_of = (
	template: string,
	node: AST.EachBlock['expression'],
) => template.slice(...span(node));

// The code that says whether any list is cut: the template's {#if} and
// {#each} blocks run over the current data, the cap of each list as in the
// template, and nothing is drawn.
function walk_code(
	template: string,
	nodes: readonly Child[] | undefined,
	depth: number,
	top: number,
): string {
	let code = '';

	for (const node of nodes ?? []) {
		if (node.type === 'IfBlock')
			code += `if (${source_of(template, node.test)}) {${walk_code(template, node.consequent.nodes, depth, top)}} else {${walk_code(template, node.alternate?.nodes, depth, top)}}\n`;
		else if (node.type === 'EachBlock') {
			const context =
				node.context?.type === 'Identifier'
					? node.context.name
					: '__item';

			code += `{ const __v = ${source_of(template, node.expression)}; const __k = ${depth === 0 ? top : '__cap'}; if (__over(__v, __k)) __c = true; for (const [${node.index ?? '__i'}, ${context}] of __list(__v, __k).entries()) {${walk_code(template, node.body.nodes, depth + 1, top)}} }\n`;
		} else if (node.type === 'Component')
			code += walk_code(template, node.fragment.nodes, depth, top);
	}

	return code;
}

// The lines a template adds to the script. `__cap` is what each nested list
// may draw, from how many items the top-level lists around them draw now;
// `__cut` is whether any list is cut now. Both are derived from `data`, so
// they follow it when it changes.
function view_script_lines(
	template: string,
	root: AST.Root,
): string[] {
	const { blocks, top } = caps(root);

	const terms = blocks
		.filter((at) => at.depth === 0)
		.map((at) => [at.block, nested_count(at.block)] as const)
		.filter(([, nested]) => nested > 0)
		.map(
			([block, nested]) =>
				`${nested} * (() => { try { return __list(${source_of(template, block.expression)}, ${top}).length; } catch { return 0; } })()`,
		);

	return [
		`\tconst __cap = $derived(__nested_cap(${['0', ...terms].join(' + ')}));`,
		`\tconst __cut = $derived.by(() => { let __c = false; try { ${walk_code(template, root.fragment.nodes, 0, top).replaceAll('\n', ' ')} } catch {} return __c; });`,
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
	const { blocks, top } = caps(root);
	let body = template;

	for (const { block, depth } of [...blocks].sort(
		(a, b) =>
			span(b.block.expression)[0] - span(a.block.expression)[0],
	)) {
		const [start, end] = span(block.expression);
		body = `${body.slice(0, start)}__list(${body.slice(start, end)}, ${depth === 0 ? top : '__cap'})${body.slice(end)}`;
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
