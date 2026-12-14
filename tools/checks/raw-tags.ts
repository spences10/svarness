import * as v from 'valibot';
import { markup_nodes } from './source.ts';

export const raw_tag_message =
	"A raw OpenTUI element outside the terminal's primitives/ folder. Use a terminal primitive, or add one there. List exceptions in raw_tag_exempt with the reason.";

/** Only the terminal draws through OpenTUI primitives. */
export function in_raw_tag_scope(path: string) {
	return (
		path.startsWith('apps/terminal/src/') &&
		path.endsWith('.svelte') &&
		!path.startsWith('apps/terminal/src/primitives/')
	);
}

/** A lowercase element or `<svelte:element>`. */
const raw_element = v.looseObject({
	type: v.picklist(['RegularElement', 'SvelteElement']),
});

/** 1-based lines of each raw renderer element in a component's markup. */
export function raw_tag_lines(
	file: string,
	source: string,
): number[] {
	return markup_nodes(file, source).flatMap(({ node, line }) =>
		v.is(raw_element, node) ? [line] : [],
	);
}
