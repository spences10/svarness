import { parse } from 'svelte/compiler';
import ts from 'typescript6';
import * as v from 'valibot';
import { line_of, script_regions } from './source.ts';

export const nested_ternary_message =
	'A ternary is one either/or. For more branches use if/return in a function or $derived.by, {#if} blocks in markup, or a lookup object keyed by one value.';

const node_list = v.array(v.unknown());
const node_fields = v.record(v.string(), v.unknown());

const ternary = v.looseObject({
	type: v.literal('ConditionalExpression'),
	start: v.number(),
});

function unwrap(node: ts.Node): ts.Node {
	if (
		ts.isParenthesizedExpression(node) ||
		ts.isAsExpression(node) ||
		ts.isSatisfiesExpression(node) ||
		ts.isNonNullExpression(node)
	)
		return unwrap(node.expression);

	return node;
}

/** Whether this ternary is itself a part of an outer ternary. */
function in_ternary(node: ts.Node) {
	let parent = node.parent;

	while (parent && unwrap(parent) !== parent) parent = parent.parent;

	return parent !== undefined && ts.isConditionalExpression(parent);
}

function script_lines(file: string, source: string) {
	const lines: number[] = [];

	for (const region of script_regions(file, source)) {
		const visit = (node: ts.Node) => {
			if (
				ts.isConditionalExpression(node) &&
				!in_ternary(node) &&
				[node.condition, node.whenTrue, node.whenFalse].some((part) =>
					ts.isConditionalExpression(unwrap(part)),
				)
			)
				lines.push(line_of(source, region, node));
			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return lines;
}

/** Template expressions, which script_regions leaves out. */
function markup_lines(file: string, source: string) {
	if (!file.endsWith('.svelte')) return [];
	const lines: number[] = [];

	// Svelte's markup tree is walked as plain data: lists, and nodes
	// read field by field.
	const pending: { value: unknown; inside: boolean }[] = [];

	pending.push({
		value: parse(source, { modern: true, filename: file }).fragment,
		inside: false,
	});

	for (let next = pending.pop(); next; next = pending.pop()) {
		const { value, inside } = next;

		if (v.is(node_list, value)) {
			for (const child of value)
				pending.push({ value: child, inside });

			continue;
		}

		if (!v.is(node_fields, value)) continue;
		const is_ternary = v.is(ternary, value);

		if (
			is_ternary &&
			!inside &&
			[value.test, value.consequent, value.alternate].some((part) =>
				v.is(ternary, part),
			)
		)
			lines.push(source.slice(0, value.start).split('\n').length);

		for (const [key, child] of Object.entries(value))
			if (key !== 'metadata')
				pending.push({ value: child, inside: is_ternary });
	}

	return lines;
}

/**
 * A ternary is one either/or; a chain of them hides the branches.
 * Returns the line of each outermost ternary that has another ternary
 * directly in its condition or a branch, in scripts and Svelte markup.
 */
export function nested_ternary_lines(
	file: string,
	source: string,
): number[] {
	return [
		...script_lines(file, source),
		...markup_lines(file, source),
	].sort((a, b) => a - b);
}
