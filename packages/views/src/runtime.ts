// Helpers a compiled view imports. They run with host privileges, so they take
// data and never call into it.

// The host links this specifier to its already-loaded UI components.
export const view_library = '@svarness/ui/view-components';

// Most items one {#each} renders.
export const max_items = 200;

// Most items all of a view's {#each} blocks draw together.
export const max_render_items = 2000;

// What an {#each} iterates: an array, cut to `cap`. Anything else is empty, so
// an array-like such as {length: 1e9} cannot make Svelte allocate.
export const take = (
	value: unknown,
	cap: number,
): readonly unknown[] =>
	Array.isArray(value) ? value.slice(0, cap) : [];

// The most items each of these lists may draw so that together they draw at
// most `budget`: max_items if they all fit; otherwise the lists that are
// shorter than their fair share draw everything, and the rest split what is
// left evenly. Only the lengths count, so it is the same for the same data.
export function level(lengths: readonly number[], budget: number) {
	const sorted = lengths
		.map((length) => Math.min(length, max_items))
		.sort((a, b) => a - b);

	let left = budget;

	for (const [i, length] of sorted.entries()) {
		const share = Math.floor(left / (sorted.length - i));

		if (length > share) return share;
		left -= length;
	}

	return max_items;
}

// A template's {#if} and {#each} blocks, with each expression as `R`. A
// closure reads its expression from `data` and the {#each} item and index of
// every enclosing block, in order.
export type ViewShape<R> = (
	| { test: R; yes: ViewShape<R>; no: ViewShape<R> }
	| { list: R; body: ViewShape<R>; fallback: ViewShape<R> }
)[];

// What a view's script returns: JSON.
export type ViewData =
	| null
	| boolean
	| number
	| string
	| ViewData[]
	| { [key: string]: ViewData };

export type Read = (
	data: ViewData,
	...scope: ViewData[]
) => ViewData | undefined;

// How many items each {#each} may draw, and whether any list is cut.
export type Plan = { top: number; nested: number; cut: boolean };

type ReachedList = {
	length: number;
	items: ViewData[];
	body: ViewShape<Read>;
	scope: ViewData[];
};

// The lists reached from `nodes` without going into an {#each} body: those
// under a taken {#if} branch, and under the fallback of an empty list. A block
// that cannot be read is left out.
function reach(
	nodes: ViewShape<Read>,
	data: ViewData,
	scope: ViewData[],
	found: ReachedList[],
) {
	for (const node of nodes) {
		try {
			if ('test' in node)
				reach(
					node.test(data, ...scope) ? node.yes : node.no,
					data,
					scope,
					found,
				);
			else {
				const value = node.list(data, ...scope);
				const items = Array.isArray(value) ? value : [];
				found.push({
					length: items.length,
					items,
					body: node.body,
					scope,
				});

				if (!items.length) reach(node.fallback, data, scope, found);
			}
		} catch {
			// Left out, as when the view draws it.
		}
	}
}

// Works out the caps for a template and the data it shows now. Top-level
// lists share max_render_items; the nested lists inside the rows they draw
// share what is left. Nothing is kept between calls.
export function plan_view(
	shape: ViewShape<Read>,
	data: ViewData,
): Plan {
	const top: ReachedList[] = [];
	reach(shape, data, [], top);

	const top_cap = level(
		top.map((list) => list.length),
		max_render_items,
	);

	let drawn = 0;
	const nested: ReachedList[] = [];

	for (const list of top) {
		const rows = list.items.slice(0, top_cap);
		drawn += rows.length;

		for (const [i, item] of rows.entries())
			reach(list.body, data, [...list.scope, item, i], nested);
	}

	const nested_cap = level(
		nested.map((list) => list.length),
		max_render_items - drawn,
	);

	return {
		top: top_cap,
		nested: nested_cap,
		cut:
			top.some((list) => list.length > top_cap) ||
			nested.some((list) => list.length > nested_cap),
	};
}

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
