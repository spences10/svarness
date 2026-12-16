export const max_items = 200;

export const max_render_items = 2000;

export const take = (
	value: unknown,
	cap: number,
): readonly unknown[] =>
	Array.isArray(value) ? value.slice(0, cap) : [];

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

export type ViewShape<R> = (
	| { test: R; yes: ViewShape<R>; no: ViewShape<R> }
	| { list: R; body: ViewShape<R>; fallback: ViewShape<R> }
)[];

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

export type Plan = { top: number; nested: number; cut: boolean };

type ReachedList = {
	length: number;
	items: ViewData[];
	body: ViewShape<Read>;
	scope: ViewData[];
};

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
		} catch {}
	}
}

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
