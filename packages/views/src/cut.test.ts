import { expect, test } from 'vite-plus/test';
import { view_is_cut as is_cut } from './cut.ts';
import { max_items, type ViewData } from './runtime.ts';
import { validate_template } from './validate.ts';

const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

const nested =
	'<Box>{#each data.groups as g}{#each g.rows as r}<Text>{r}</Text>{/each}{/each}</Box>';

const groups = (outer: number, inner: number) => ({
	groups: rows(outer).map(() => ({ rows: rows(inner) })),
});

const flat = '{#each data.a as x}<Text>{x}</Text>{/each}';

// Lists data.l0 .. data.l<n-1>, one {#each} each.
const many = (n: number) =>
	rows(n)
		.map((k) => `{#each data.l${k} as x}<Text>{x}</Text>{/each}`)
		.join('');

const lists = (...lengths: number[]) =>
	Object.fromEntries(lengths.map((n, k) => [`l${k}`, rows(n)]));

function view_is_cut(template: string, data: ViewData) {
	const checked = validate_template(template);

	if (!checked.ok) throw new Error(checked.errors.join('\n'));

	return is_cut(checked.root, data);
}

test('a view that fits is not cut', () => {
	expect(view_is_cut(nested, groups(10, 100))).toBe(false);
	expect(view_is_cut(nested, groups(0, 0))).toBe(false);
	expect(view_is_cut(flat, { a: rows(150) })).toBe(false);
	expect(view_is_cut(flat, { a: rows(max_items) })).toBe(false);
	expect(
		view_is_cut(many(6), lists(190, 190, 190, 190, 190, 190)),
	).toBe(false);
	expect(
		view_is_cut(many(10), lists(3, 3, 3, 3, 3, 3, 3, 3, 3, 180)),
	).toBe(false);
});

test('one list over max_items is cut', () => {
	expect(view_is_cut(flat, { a: rows(max_items + 1) })).toBe(true);
});

test('lists that together hold more than the budget are cut', () => {
	expect(
		view_is_cut(many(20), lists(...rows(20).map(() => 190))),
	).toBe(true);
	expect(view_is_cut(nested, groups(30, 100))).toBe(true);
	expect(view_is_cut(nested, groups(50, max_items / 2))).toBe(true);
});

test('only the lists that would draw count', () => {
	const unused = `${many(10)}{#if data.no}{#each data.l10 as x}<Text>{x}</Text>{/each}{/if}`;

	const data = {
		...lists(...rows(11).map(() => 190)),
		no: false,
	};

	expect(view_is_cut(unused, data)).toBe(false);
	expect(view_is_cut(unused, { ...data, no: true })).toBe(true);
});

test('a list in a fallback is cut like any other', () => {
	const fallback =
		'<Box>{#each data.e as x}<Text>{x}</Text>{:else}{#each data.b as y}<Text>{y}</Text>{/each}{/each}</Box>';

	expect(view_is_cut(fallback, { e: [], b: rows(500) })).toBe(true);
	expect(view_is_cut(fallback, { e: [1], b: rows(500) })).toBe(false);
	expect(view_is_cut(fallback, { e: [], b: rows(5) })).toBe(false);

	const inner =
		'<Box>{#each data.e as x}<Text>{x}</Text>{:else}{#each data.g as g}{#each g as y}<Text>{y}</Text>{/each}{/each}{/each}</Box>';

	expect(
		view_is_cut(inner, {
			e: [],
			g: rows(30).map(() => rows(100)),
		}),
	).toBe(true);
});

test('a cut seen next to a block that cannot be read still counts, and one is never invented', () => {
	const a = rows(500);
	const arithmetic = '{#if data.t > 0}<Text>t</Text>{/if}';

	expect(
		view_is_cut(`<Box>${flat}${arithmetic}</Box>`, { a, t: 1 }),
	).toBe(true);
	expect(
		view_is_cut(`<Box>${arithmetic}${flat}</Box>`, { a, t: 1 }),
	).toBe(true);
	expect(
		view_is_cut(
			`<Box>${flat}{#each data.b.slice(0, 3) as x}<Text>{x}</Text>{/each}</Box>`,
			{ a, b: [1, 2, 3, 4] },
		),
	).toBe(true);
	expect(
		view_is_cut(
			`<Box>${arithmetic}{#each data.b.slice(0, 3) as x}<Text>{x}</Text>{/each}</Box>`,
			{
				t: 1,
				b: rows(500),
			},
		),
	).toBe(false);
});
