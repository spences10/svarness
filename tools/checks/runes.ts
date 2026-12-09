import ts from 'typescript6';
import { line_of, script_regions } from './source.ts';

/** Svelte UI checked for runes; other packages are not Svelte UI. */
const runes_scopes: readonly string[] = [
	'apps/web/src/',
	'apps/terminal/src/',
	'packages/ui/src/',
];

/** Whether a repository-relative path is Svelte UI checked for runes. */
export const in_runes_scope = (path: string) =>
	runes_scopes.some((scope) => path.startsWith(scope));

// Reading effect status is fine; creating an effect is not.
const effect_queries = new Set(['tracking', 'pending']);

export const no_effect_message =
	'Do not use $effect: derive state with $derived, update it in event handlers, and set up DOM or library work with {@attach} or onMount.';

/**
 * $effect is an escape hatch, and models reach for it to sync state.
 * App code derives state, reacts in handlers and sets up DOM work in
 * attachments instead. Returns the lines that create an effect.
 */
export function effect_lines(file: string, source: string): number[] {
	const lines: number[] = [];

	for (const region of script_regions(file, source)) {
		const visit = (node: ts.Node) => {
			if (ts.isIdentifier(node) && node.text === '$effect') {
				const parent = node.parent;

				const allowed =
					ts.isPropertyAccessExpression(parent) &&
					(parent.name === node ||
						effect_queries.has(parent.name.text));

				if (!allowed) lines.push(line_of(source, region, node));
			}

			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return lines;
}
