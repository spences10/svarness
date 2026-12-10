import { themes, view_cut_text } from '@svarness/view';
import { max_items, type ViewData } from '@svarness/views';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import Host from './view-test-host.svelte';
import { ShownData } from './view-test-store.svelte.ts';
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

for (const width of [36, 100]) {
	test(`a view under the caps draws every row and no note at ${width} columns`, async () => {
		const view = await mount(nested, groups(2, 20), width);
		const out = view.frame();
		await view.dispose();
		expect(out).toContain('g0-row-0');
		expect(out).toContain('g1-row-19');
		expect(out).not.toContain('View cut');
	});

	test(`nested lists that each stay under ${max_items} but multiply past the budget are cut with a note at ${width} columns`, async () => {
		const view = await mount(nested, groups(30, 100), width);
		const out = view.frame();
		await view.dispose();
		// 30 groups share the nested half of the budget: 33 rows each.
		expect(out).toContain('g0-row-32');
		expect(out).toContain('g29-row-32');
		expect(out).not.toContain('g0-row-33');
		expect(out).toContain(view_cut_text.slice(0, width - 6));
	});
}

test('one list over the per-list limit is cut with the note', async () => {
	const view = await mount(flat, items(max_items + 5), 100);
	const out = view.frame();
	await view.dispose();
	expect(drawn(out)).toBe(max_items);
	expect(out).toContain(view_cut_text);
});

test('a small view that updates keeps drawing all of its rows, with no note', async () => {
	const view = await mount(flat, items(150), 100);

	for (let update = 1; update <= 20; update++) {
		await view.show(items(150));
		const out = view.frame();
		expect(drawn(out), `update ${update}`).toBe(150);
		expect(out).not.toContain('View cut');
	}

	await view.dispose();
});

test('the note follows the data: it shows when the data grows past the cap and goes when it shrinks', async () => {
	const view = await mount(flat, items(10), 100);
	expect(drawn(view.frame())).toBe(10);
	expect(view.frame()).not.toContain('View cut');
	await view.show(items(250));
	expect(drawn(view.frame())).toBe(max_items);
	expect(view.frame()).toContain(view_cut_text);
	await view.show(items(10));
	expect(drawn(view.frame())).toBe(10);
	expect(view.frame()).not.toContain('View cut');
	await view.dispose();
});

test('nested lists are still cut with the note after an update', async () => {
	const view = await mount(nested, groups(2, 5), 100);
	expect(view.frame()).not.toContain('View cut');
	await view.show(groups(30, 100));
	const out = view.frame();
	await view.dispose();
	expect(out).toContain('g29-row-32');
	expect(out).not.toContain('g0-row-33');
	expect(out).toContain(view_cut_text);
});
