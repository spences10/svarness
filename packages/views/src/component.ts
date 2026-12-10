import { parse_checked, size_errors, type Node } from './validate.ts';

// After the template, so it reads `cut` once every list has been drawn.
const cut_note = '\n<Cut cut={__budget.cut} />\n';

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
	"\timport Cut from '@svarness/ui/view-cut.svelte';",
	"\timport { RenderBudget } from '@svarness/views/runtime';",
	'\tlet { data } = $props();',
	'\tconst __budget = new RenderBudget();',
	'\tconst __list = __budget.list;',
	'\tconst { Box, Text, Span } = get_primitives();',
	'</script>',
	'',
].join('\n');

// A component for a validated template: the fixed script, then the template
// with each {#each} expression wrapped in the list guard, then the note shown
// when a list was cut. Throws if the template is invalid, or if the result does not parse back to exactly that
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
	// SAFETY: the parsed root is read structurally, as in validate.ts.
	const script = second.root.instance as Node | undefined;

	if (
		second.errors.length ||
		!script ||
		script.start !== 0 ||
		source.slice(0, script.end) + '\n' !== view_script ||
		source.slice(view_script.length) !== body
	)
		throw new Error('Invalid view template: wrapping failed.');

	return source + cut_note;
}
