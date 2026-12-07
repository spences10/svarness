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
