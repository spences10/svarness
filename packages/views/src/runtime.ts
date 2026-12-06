// Helpers a compiled view imports. They run with host privileges, so they take
// data and never call into it.

// Most items one {#each} renders. Two levels of nesting at most, so a view
// draws at most max_items² rows.
export const max_items = 200;

// What an {#each} iterates: an array, cut to max_items. Anything else is
// empty, so an array-like such as {length: 1e9} cannot make Svelte allocate.
export function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value.slice(0, max_items) : [];
}

// A link target only when it is an absolute http(s) URL.
export function safe_href(value: unknown): string | undefined {
	if (typeof value !== 'string' || !/^https?:\/\/\S+$/i.test(value))
		return undefined;

	try {
		const url = new URL(value);

		return url.protocol === 'http:' || url.protocol === 'https:'
			? url.href
			: undefined;
	} catch {
		return undefined;
	}
}
