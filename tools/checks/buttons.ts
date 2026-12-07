import * as v from 'valibot';
import { markup_nodes } from './source.ts';

/**
 * The browser twin is the terminal's twin: what a key or drag-and-drop
 * does needs no button (.agents/skills/ui-check/SKILL.md; Send, Attach,
 * Steer, Dictate and ask_user's Answer were each added and removed). The
 * composer and the page halves of extensions are where they keep
 * appearing, so a `<button` there is reported unless it is listed in
 * `composer_button_exempt` with its reason.
 */
const composer_files = [
	/^apps\/web\/src\/client\/composer\.svelte$/,
	/^apps\/web\/src\/client\/extensions\//,
];

export const in_composer_scope = (path: string) =>
	composer_files.some((pattern) => pattern.test(path));

export const no_button_message =
	"No button in the composer or an extension's page half: name the key in the placeholder or a hint instead (ui-check). If no key can do it, list the file in composer_button_exempt with the reason.";

/** 1-based lines that open a `<button`. */
export function button_lines(text: string): number[] {
	return text
		.split('\n')
		.flatMap((line, i) => (/<button\b/.test(line) ? [i + 1] : []));
}

/** Browser-twin components whose buttons must name their key. */
export const in_button_key_scope = (path: string) =>
	path.startsWith('apps/web/src/client/') && path.endsWith('.svelte');

export const button_key_message =
	'A button in the browser twin names the key that does the same, as aria-keyshortcuts="…" (ui-check). Add the key in the terminal first if there is none; a button no key can stand for goes in button_key_exempt with the reason.';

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
