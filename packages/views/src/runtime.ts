// Helpers a compiled view imports. They run with host privileges, so they take
// data and never call into it.

// Most items one {#each} renders.
export const max_items = 200;

// Most items all of a view's {#each} blocks render together. Nested blocks
// that each stay under max_items would otherwise multiply (200 × 200).
export const max_render_items = 2000;

// What one rendered view has left to draw. Each view makes its own, and every
// {#each} takes its items from it in render order, so the first items show and
// the rest are cut. `list` is what an {#each} iterates: an array, cut to
// max_items and to what is left. Anything else is empty, so an array-like such
// as {length: 1e9} cannot make Svelte allocate. `cut` is true once any list was
// shortened.
export class RenderBudget {
	left: number;
	cut = false;

	constructor(total = max_render_items) {
		this.left = total;
	}

	list = (value: unknown): readonly unknown[] => {
		if (!Array.isArray(value)) return [];
		const take = Math.min(value.length, max_items, this.left);

		if (take < value.length) this.cut = true;
		this.left -= take;

		return value.slice(0, take);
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
