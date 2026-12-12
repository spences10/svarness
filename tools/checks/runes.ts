import ts from 'typescript6';
import type { ParsedSource } from './source.ts';

const runes_scopes: readonly string[] = [
	'apps/web/src/',
	'apps/terminal/src/',
	'packages/ui/src/',
];

/** Whether the effect check covers this repository-relative path. */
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
export function effect_lines({ scripts }: ParsedSource): number[] {
	const lines: number[] = [];

	for (const { nodes, line_of } of scripts) {
		for (const node of nodes) {
			if (!ts.isIdentifier(node) || node.text !== '$effect') continue;
			const parent = node.parent;

			const allowed =
				ts.isPropertyAccessExpression(parent) &&
				(parent.name === node ||
					effect_queries.has(parent.name.text));

			if (!allowed) lines.push(line_of(node));
		}
	}

	return lines;
}
