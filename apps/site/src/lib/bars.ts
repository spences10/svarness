/**
 * A text bar from `bar` (packages/view/src/bars.ts) split into its
 * filled cells and its ░ padding, so each can take its own colour.
 */
export function bar_parts(bar: string): [string, string] {
	const at = bar.indexOf('░');

	return at < 0 ? [bar, ''] : [bar.slice(0, at), bar.slice(at)];
}
