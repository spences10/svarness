import { themes, view_cut_text } from '@svarness/presentation';
import { max_items, type ViewData } from '@svarness/views';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import Host from './test/view-test-host.svelte';
import { ShownData } from './test/view-test-store.svelte.ts';
import { load_view } from './views.ts';

const nested = `<Box>
	{#each data.groups as group}
		{#each group as row}
			<Text>{row}</Text>
		{/each}
	{/each}
</Box>`;

const flat = '<Box>{#each data.a as x}<Text>{x}</Text>{/each}</Box>';

const groups = (outer: number, inner: number) => ({
	groups: Array.from({ length: outer }, (_, g) =>
		Array.from({ length: inner }, (_, i) => `g${g}-row-${i}`),
	),
});

const items = (n: number) => ({
	a: Array.from({ length: n }, (_, i) => `n${i}`),
});

// A view drawn in a terminal tall enough for every row it keeps; `show`
// replaces its data and draws again.
async function mount(
	template: string,
	data: ViewData,
	width: number,
) {
	const view = await load_view(template);
	const shown = new ShownData(data);

	const ui = await testRender(Host, {
		width,
		height: 3000,
		props: { view, shown, theme: themes[0] },
	});

	await ui.renderOnce();

	return {
		frame: () => ui.captureCharFrame(),
		show: async (next: ViewData) => {
			shown.data = next;
			await ui.renderOnce();
		},
		dispose: () => ui.dispose(),
	};
}

const drawn = (frame: string) =>
	frame.match(/\bn\d+\b/g)?.length ?? 0;

// Lists data.l0 .. data.l<n-1>, one {#each} each, items like "l3-17".
const many = (n: number) =>
	`<Box>${Array.from({ length: n }, (_, k) => `{#each data.l${k} as x}<Text>{x}</Text>{/each}`).join('')}</Box>`;

const lists = (...lengths: number[]) =>
	Object.fromEntries(
		lengths.map((n, k) => [
			`l${k}`,
			Array.from({ length: n }, (_, i) => `l${k}-${i}`),
		]),
	);

// How many items of each list `many` drew.
function counts(frame: string, n: number) {
	const found = Array.from({ length: n }, () => 0);

	for (const [, k] of frame.matchAll(/\bl(\d+)-\d+\b/g))
		found[Number(k)]++;

	return found;
}

const note = (frame: string) => frame.includes('View cut');

test('one list of 150 shows all of it, with no note', async () => {
	const view = await mount(flat, items(150), 100);
	const out = view.frame();
	await view.dispose();
	expect(drawn(out)).toBe(150);
	expect(note(out)).toBe(false);
});

test('six lists of 190 (1140 items) show in full, with no note', async () => {
	const view = await mount(
		many(6),
		lists(...Array(6).fill(190)),
		100,
	);

	const out = view.frame();
	await view.dispose();
	expect(counts(out, 6)).toEqual(Array(6).fill(190));
	expect(note(out)).toBe(false);
});

test('nine lists of 3 and one of 180 show in full, with no note', async () => {
	const view = await mount(
		many(10),
		lists(...Array(9).fill(3), 180),
		100,
	);

	const out = view.frame();
	await view.dispose();
	expect(counts(out, 10)).toEqual([...Array(9).fill(3), 180]);
	expect(note(out)).toBe(false);
});

test('twenty lists of 190 are each cut to 100, with the note', async () => {
	const view = await mount(
		many(20),
		lists(...Array(20).fill(190)),
		100,
	);

	const out = view.frame();
	await view.dispose();
	expect(counts(out, 20)).toEqual(Array(20).fill(100));
	expect(note(out)).toBe(true);
});

test('a list under a false {#if} does not shrink the others', async () => {
	const template = `<Box>{#each data.l0 as x}<Text>{x}</Text>{/each}{#each data.l1 as x}<Text>{x}</Text>{/each}{#each data.l2 as x}<Text>{x}</Text>{/each}{#each data.l3 as x}<Text>{x}</Text>{/each}{#each data.l4 as x}<Text>{x}</Text>{/each}{#if data.no}{#each data.l5 as x}<Text>{x}</Text>{/each}{/if}{#each data.l6 as x}<Text>{x}</Text>{/each}</Box>`;

	const view = await mount(
		template,
		{ ...lists(...Array(7).fill(190)), no: false },
		100,
	);

	const out = view.frame();
	await view.dispose();
	expect(counts(out, 7)).toEqual([190, 190, 190, 190, 190, 0, 190]);
	expect(note(out)).toBe(false);
});

const group_rows = (frame: string) =>
	frame.match(/\bg\d+-row-\d+\b/g)?.length ?? 0;

test('30 groups of 100 are cut evenly with the note', async () => {
	const view = await mount(nested, groups(30, 100), 100);
	const out = view.frame();
	await view.dispose();
	// 30 outer rows leave 1970 for the 30 inner lists: 65 each.
	expect(group_rows(out)).toBe(30 * 65);
	expect(out).toContain('g29-row-64');
	expect(out).not.toContain('g0-row-65');
	expect(note(out)).toBe(true);
});

test('250 groups of 100 never draw more than 2000 items', async () => {
	const view = await mount(nested, groups(250, 100), 100);
	const out = view.frame();
	await view.dispose();
	// 200 groups draw (the outer list is cut to 200) and share the other 1800.
	expect(group_rows(out)).toBeLessThanOrEqual(2000 - 200);
	expect(group_rows(out)).toBeGreaterThan(1700);
	expect(note(out)).toBe(true);
});

for (const width of [36, 100]) {
	test(`a view that fits draws every row and no note at ${width} columns`, async () => {
		const view = await mount(nested, groups(2, 20), width);
		const out = view.frame();
		await view.dispose();
		expect(out).toContain('g0-row-0');
		expect(out).toContain('g1-row-19');
		expect(note(out)).toBe(false);
	});

	test(`a cut view says so at ${width} columns`, async () => {
		const view = await mount(nested, groups(30, 100), width);
		const out = view.frame();
		await view.dispose();
		expect(out).toContain(view_cut_text.slice(0, width - 6));
	});
}

test('a list in an {:else} fallback is cut with the note', async () => {
	const template =
		'<Box>{#each data.e as x}<Text>{x}</Text>{:else}{#each data.b as y}<Text>{y}</Text>{/each}{/each}</Box>';

	const view = await mount(template, { e: [], b: items(500).a }, 100);
	const out = view.frame();
	await view.dispose();
	expect(drawn(out)).toBe(max_items);
	expect(note(out)).toBe(true);
});

test('nested lists in an {:else} fallback are cut with the note', async () => {
	const template =
		'<Box>{#each data.e as x}<Text>{x}</Text>{:else}{#each data.groups as group}{#each group as row}<Text>{row}</Text>{/each}{/each}{/each}</Box>';

	const view = await mount(
		template,
		{ e: [], ...groups(30, 100) },
		100,
	);

	const out = view.frame();
	await view.dispose();
	expect(group_rows(out)).toBe(30 * 65);
	expect(note(out)).toBe(true);
});

test('a small view that updates keeps drawing all of its rows, with no note', async () => {
	const view = await mount(flat, items(150), 100);

	for (let update = 1; update <= 20; update++) {
		await view.show(items(150));
		const out = view.frame();
		expect(drawn(out), `update ${update}`).toBe(150);
		expect(note(out)).toBe(false);
	}

	await view.dispose();
});

test('the note shows only while the data is cut', async () => {
	const view = await mount(flat, items(10), 100);
	expect(drawn(view.frame())).toBe(10);
	expect(note(view.frame())).toBe(false);
	await view.show(items(250));
	expect(drawn(view.frame())).toBe(max_items);
	expect(note(view.frame())).toBe(true);
	await view.show(items(10));
	expect(drawn(view.frame())).toBe(10);
	expect(note(view.frame())).toBe(false);
	await view.dispose();
});

test('nested lists are cut with the note after an update, and not before', async () => {
	const view = await mount(nested, groups(2, 5), 100);
	expect(note(view.frame())).toBe(false);
	await view.show(groups(30, 100));
	const out = view.frame();
	await view.dispose();
	expect(group_rows(out)).toBe(30 * 65);
	expect(note(out)).toBe(true);
});
