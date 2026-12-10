// Helpers a compiled view imports. They run with host privileges, so they take
// data and never call into it.

// Most items one {#each} renders.
export const max_items = 200;

// Most items the {#each} blocks of a view draw together, half at the top level
// and half nested. Each {#each} gets a share of its half, worked out from the
// template and the current data alone, so what is drawn never depends on what
// was drawn before.
export const max_render_items = 2000;

const half = max_render_items / 2;

// Most items each top-level {#each} draws, for a template with this many.
export const top_cap = (lists: number) =>
	Math.min(max_items, Math.floor(half / Math.max(1, lists)));

// Most items each nested {#each} draws, when the top-level lists they sit in
// draw this many items in all (each counted once per nested list inside it).
export const nested_cap = (rows: number) =>
	Math.min(max_items, Math.floor(half / Math.max(1, rows)));

// What an {#each} iterates: an array, cut to `cap`. Anything else is empty, so
// an array-like such as {length: 1e9} cannot make Svelte allocate.
export const take = (
	value: unknown,
	cap: number,
): readonly unknown[] =>
	Array.isArray(value) ? value.slice(0, cap) : [];

// Whether `take(value, cap)` leaves items out.
export const over = (value: unknown, cap: number) =>
	Array.isArray(value) && value.length > cap;

// A link target only when it is an absolute http(s) URL; with `mailto` a mailto:
// address too, as written (reply links).
export function safe_href(
	value: unknown,
	options: { mailto?: boolean } = {},
): string | undefined {
	if (typeof value !== 'string') return undefined;

	try {
		const url = new URL(value);

		if (options.mailto && url.protocol === 'mailto:') return value;

		return /^https?:\/\/\S+$/i.test(value) &&
			(url.protocol === 'http:' || url.protocol === 'https:')
			? url.href
			: undefined;
	} catch {
		return undefined;
	}
}
