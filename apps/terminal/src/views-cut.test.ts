import { themes, view_cut_text } from '@svarness/view';
import {
	max_items,
	max_render_items,
	type ViewData,
} from '@svarness/views';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import Host from './view-test-host.svelte';
import { load_view } from './views.ts';

const nested = `<Box>
	{#each data.groups as group}
		{#each group as row}
			<Text>{row}</Text>
		{/each}
	{/each}
</Box>`;

const groups = (outer: number, inner: number) => ({
	groups: Array.from({ length: outer }, (_, g) =>
		Array.from({ length: inner }, (_, i) => `g${g}-row-${i}`),
	),
});

// The view drawn in a terminal tall enough for every row it keeps.
async function frame(
	template: string,
	data: ViewData,
	width: number,
) {
	const view = await load_view(template);

	const ui = await testRender(Host, {
		width,
		height: 3000,
		props: { view, data, theme: themes[0] },
	});

	try {
		await ui.renderOnce();

		return ui.captureCharFrame();
	} finally {
		await ui.dispose();
	}
}

for (const width of [36, 100]) {
	test(`a view under the budget draws every row and no note at ${width} columns`, async () => {
		const out = await frame(nested, groups(2, 20), width);
		expect(out).toContain('g0-row-0');
		expect(out).toContain('g1-row-19');
		expect(out).not.toContain('View cut');
	});

	test(`nested lists that each stay under ${max_items} but multiply past the budget are cut with a note at ${width} columns`, async () => {
		const outer = 30;
		const inner = 100;
		expect(outer * inner).toBeGreaterThan(max_render_items);
		const out = await frame(nested, groups(outer, inner), width);
		expect(out).toContain('g0-row-0');
		expect(out).toContain('g18-row-99');
		expect(out).not.toContain('g20-row-0');
		expect(out).toContain(view_cut_text.slice(0, width - 6));
	});
}

test('one list over the per-list limit is cut with the note', async () => {
	const out = await frame(
		'<Box>{#each data.a as x}<Text>{x}</Text>{/each}</Box>',
		{ a: Array.from({ length: max_items + 5 }, (_, i) => `n${i}`) },
		100,
	);

	expect(out).toContain(`n${max_items - 1}`);
	expect(out).not.toContain(`n${max_items} `);
	expect(out).toContain(view_cut_text);
});
