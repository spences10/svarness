import ts from 'typescript6';
import { each_node, line_of } from './source.ts';

const runes_scopes: readonly string[] = [
	'apps/web/src/',
	'apps/terminal/src/',
	'packages/ui/src/',
];

export const in_runes_scope = (path: string) =>
	runes_scopes.some((scope) => path.startsWith(scope));

const effect_queries = new Set(['tracking', 'pending']);

export const no_effect_message =
	'Do not use $effect: derive state with $derived, update it in event handlers, and set up DOM or library work with {@attach} or onMount.';

export function effect_lines(file: string, source: string): number[] {
	const lines: number[] = [];

	each_node(file, source, (node, region) => {
		if (ts.isIdentifier(node) && node.text === '$effect') {
			const parent = node.parent;

			const allowed =
				ts.isPropertyAccessExpression(parent) &&
				(parent.name === node ||
					effect_queries.has(parent.name.text));

			if (!allowed) lines.push(line_of(source, region, node));
		}
	});

	return lines;
}
