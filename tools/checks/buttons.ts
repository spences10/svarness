import * as v from 'valibot';
import { markup_nodes } from './source.ts';

/** Dashboard components whose buttons must name their key. */
export const in_button_key_scope = (path: string) =>
	path.startsWith('apps/web/src/') && path.endsWith('.svelte');

export const button_key_message =
	'Name the dashboard button’s keyboard shortcut with aria-keyshortcuts. If there is no equivalent key, list the component in button_key_exempt with the reason.';

/** `aria-keyshortcuts` alone, or `=""`: one text node, empty. */
const no_value = v.union([
	v.literal(true),
	v.array(
		v.looseObject({
			type: v.literal('Text'),
			data: v.pipe(v.string(), v.regex(/^\s*$/)),
		}),
	),
]);

const key_attribute = v.looseObject({
	type: v.literal('Attribute'),
	name: v.literal('aria-keyshortcuts'),
	value: v.unknown(),
});

const button = v.looseObject({
	type: v.literal('RegularElement'),
	name: v.literal('button'),
	attributes: v.array(v.unknown()),
});

/** 1-based lines of each `<button>` without `aria-keyshortcuts`. */
export function unnamed_button_lines(
	file: string,
	source: string,
): number[] {
	return markup_nodes(file, source).flatMap(({ node, line }) => {
		if (!v.is(button, node)) return [];

		const named = node.attributes.some(
			(attribute) =>
				v.is(key_attribute, attribute) &&
				!v.is(no_value, attribute.value),
		);

		return named ? [] : [line];
	});
}
