import * as v from 'valibot';
import { markup_nodes } from './source.ts';

/**
 * Each app is one app with a thin view layer (docs/web.md): shared
 * components live in packages/ui and are written against the Box, Text,
 * Span and Link primitives, and the only place an app writes a raw
 * renderer element (OpenTUI's `box`, `text`, `span`, `scrollbox`,
 * `input`; HTML's `div`, `button`, `p`) is its own `primitives/` folder.
 */
const raw_scopes = [
	'apps/terminal/src/',
	'apps/web/src/client/',
] as const;

export const raw_tag_message =
	"A raw renderer element outside the app's primitives/ folder. Write the component in packages/ui against Box, Text, Span and Link (packages/ui/src/primitives.ts), or add the primitive it needs to both apps' primitives/ folders; one that cannot be shared goes in raw_tag_exempt with the reason.";

/** Whether a component is one the raw-tag check reads. */
export function in_raw_tag_scope(path: string) {
	const scope = raw_scopes.find((prefix) => path.startsWith(prefix));

	return (
		scope !== undefined &&
		path.endsWith('.svelte') &&
		!path.startsWith(`${scope}primitives/`)
	);
}

/** A lowercase element (OpenTUI's or HTML's) or `<svelte:element>`. */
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
