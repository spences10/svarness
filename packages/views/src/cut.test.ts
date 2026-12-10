import { expect, test } from 'vite-plus/test';
import { view_is_cut } from './cut.ts';
import { max_items, max_render_items } from './runtime.ts';
import { validate_template } from './validate.ts';

const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

const nested =
	'<Box>{#each data.groups as g}{#each g.rows as r}<Text>{r}</Text>{/each}{/each}</Box>';

const groups = (outer: number, inner: number) => ({
	groups: rows(outer).map(() => ({ rows: rows(inner) })),
});

test('the test templates are valid', () => {
	expect(validate_template(nested)).toEqual({ ok: true });
});

test('a view under the budget is not cut', () => {
	expect(view_is_cut(nested, groups(10, 100))).toBe(false);
	expect(view_is_cut(nested, groups(0, 0))).toBe(false);
	expect(
		view_is_cut('{#each data.a as x}<Text>{x}</Text>{/each}', {
			a: rows(max_items),
		}),
	).toBe(false);
});

test('one list over max_items is cut', () => {
	expect(
		view_is_cut('{#each data.a as x}<Text>{x}</Text>{/each}', {
			a: rows(max_items + 1),
		}),
	).toBe(true);
});

test('nested lists that each stay under max_items but multiply past the budget are cut', () => {
	const outer = 50;
	const inner = max_items / 2;
	expect(outer * inner).toBeGreaterThan(max_render_items);
	expect(view_is_cut(nested, groups(outer, inner))).toBe(true);
});

test('only the branch that would draw counts', () => {
	const template =
		'{#each data.n as g}{#if data.show}{#each g as x}<Text>{x}</Text>{/each}{:else}<Text>none</Text>{/if}{/each}';

	const n = rows(20).map(() => rows(max_items));
	expect(view_is_cut(template, { show: false, n })).toBe(false);
	expect(view_is_cut(template, { show: true, n })).toBe(true);
});
