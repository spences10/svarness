import { expect, test } from 'vite-plus/test';
import { view_is_cut } from './cut.ts';
import { max_items } from './runtime.ts';
import { validate_template } from './validate.ts';

const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

const nested =
	'<Box>{#each data.groups as g}{#each g.rows as r}<Text>{r}</Text>{/each}{/each}</Box>';

const groups = (outer: number, inner: number) => ({
	groups: rows(outer).map(() => ({ rows: rows(inner) })),
});

const flat = '{#each data.a as x}<Text>{x}</Text>{/each}';

test('the test templates are valid', () => {
	expect(validate_template(nested)).toEqual({ ok: true });
});

test('a view under the caps is not cut', () => {
	expect(view_is_cut(nested, groups(10, 100))).toBe(false);
	expect(view_is_cut(nested, groups(0, 0))).toBe(false);
	expect(view_is_cut(flat, { a: rows(max_items) })).toBe(false);
});

test('one list over max_items is cut', () => {
	expect(view_is_cut(flat, { a: rows(max_items + 1) })).toBe(true);
});

test('nested lists that each stay under max_items but multiply past the budget are cut', () => {
	expect(view_is_cut(nested, groups(50, max_items / 2))).toBe(true);
	expect(view_is_cut(nested, groups(30, 100))).toBe(true);
});

test('only the branch that would draw counts', () => {
	const template =
		'{#if data.show}{#each data.a as x}<Text>{x}</Text>{/each}{:else}<Text>none</Text>{/if}';

	const a = rows(max_items + 1);
	expect(view_is_cut(template, { show: false, a })).toBe(false);
	expect(view_is_cut(template, { show: true, a })).toBe(true);
});

test('a cut seen before a block that cannot be read still counts', () => {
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
});
