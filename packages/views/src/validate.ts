import {
	max_template_bytes,
	max_view_name_chars,
} from '@svarness/domain';
import { parse, type AST } from 'svelte/compiler';
import { check_fragment, type Walk } from './validate-nodes.ts';

export { max_pad, view_methods } from './validate-expression.ts';

export {
	max_each_depth,
	max_template_depth,
	view_components,
} from './validate-nodes.ts';

export function view_name_problem(label: string) {
	if (!label) return 'name is empty.';
	const length = Array.from(label).length;

	if (length > max_view_name_chars)
		return `name is ${length} characters; the limit is ${max_view_name_chars}.`;

	if (!/^[\p{L}\p{N} ._-]+$/u.test(label))
		return 'use letters, digits, spaces, dots, dashes or underscores.';
}

export type Validation =
	| { ok: true }
	| { ok: false; errors: string[] };

type Parsed = Pick<Walk, 'errors' | 'each_ranges'> & {
	root?: AST.Root;
};

export function parse_checked(
	source: string,
	wrapped: boolean,
): Parsed {
	const errors = wrapped ? [] : size_errors(source);

	if (errors.length) return { errors, each_ranges: [] };
	const walk: Walk = { errors, wrapped, each_ranges: [] };
	let root: AST.Root;

	try {
		root = parse(source, { modern: true });
	} catch (error) {
		const message =
			error instanceof Error ? error.message.split('\n')[0] : '';

		return {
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
		root.fragment,
		{
			content: 'block',
			scope: { names: new Set(), indexes: new Set() },
			depth: 0,
			each_depth: 0,
		},
		walk,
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

export function validate_template(source: string): Validation {
	const { errors } = parse_checked(source, false);

	return errors.length
		? { ok: false, errors: [...new Set(errors)].slice(0, 20) }
		: { ok: true };
}
