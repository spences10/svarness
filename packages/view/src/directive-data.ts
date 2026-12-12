import {
	find_spec,
	split_list_row,
	validate,
	type TreeEntry,
	type DirectiveValidation,
} from '@svarness/directives';
import { plain_text, type MarkdownNode } from '@svarness/markdown';
import { nodes_of as nodes } from './markdown-cells.ts';
import {
	unknown_directive_text,
	wrong_directive_kind_text,
} from './wording/directive.ts';

// Both renderers and the activity fold must accept the same markers.
export function read_directive(node: MarkdownNode) {
	const name =
		typeof node.attrs.name === 'string' ? node.attrs.name : '';

	const spec = find_spec(name);
	const container = node.kind === 'directive_container';
	let checked: DirectiveValidation;

	if (!spec) checked = { ok: false, error: unknown_directive_text };
	else if (spec.kind !== (container ? 'container' : 'leaf')) {
		const marker = spec.kind === 'leaf' ? '::' : ':::';
		checked = {
			ok: false,
			error: wrong_directive_kind_text(spec.kind, marker, name),
		};
	} else {
		// SAFETY: the Markdown parser supplies a record; validate checks each field.
		checked = validate(
			name,
			node.attrs.args as Parameters<typeof validate>[1],
		);
	}

	// Skills are self-contained. Other internal directives refer to one
	// record per reply, which only the first valid marker can display.
	const record =
		spec?.internal && name !== 'skill' && checked.ok
			? `${name}:${checked.args.index ?? checked.args.id ?? ''}`
			: undefined;

	return { name, spec, container, checked, record };
}

// Label and value text of each row of a chart body: a 2-column table or a list.
export function chart_rows(node: MarkdownNode): [string, string][] {
	const out: [string, string][] = [];

	for (const child of node.children) {
		if (typeof child === 'string') continue;

		if (child.kind === 'table')
			for (const row of nodes(child, 'table_row')) {
				const cells = nodes(row, 'table_cell');
				out.push([
					cells[0] ? plain_text(cells[0]) : '',
					cells[1] ? plain_text(cells[1]) : '',
				]);
			}
		else if (child.kind === 'list')
			for (const item of nodes(child, 'list_item'))
				out.push(split_list_row(plain_text(item).trim()));
	}

	return out;
}

export function tree_entries(list: MarkdownNode): TreeEntry[] {
	return nodes(list, 'list_item').map((item) => {
		const nested = nodes(item, 'list');

		const name = item.children
			.filter((c) => typeof c === 'string' || c.kind !== 'list')
			.map(plain_text)
			.join('')
			.trim();

		return { name, children: nested.flatMap(tree_entries) };
	});
}
