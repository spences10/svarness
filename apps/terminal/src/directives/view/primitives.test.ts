import { themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test } from 'vite-plus/test';
import Host from '../../test/view/host.svelte';
import { load_view } from '../../views.ts';

test('view drawings keep text literal and ignore malformed data', async () => {
	const view = await load_view(`<Box>
		<Callout kind={data.kind} title={data.title} text={data.text} />
		<Chart rows={data.rows} />
		<Chart type="sparkline" rows={data.rows} />
		<Tree paths={data.paths} />
	</Box>`);

	const data = {
		kind: '__proto__',
		title: {},
		text: '*plain* ::view(index=0)',
		rows: [
			null,
			{ label: 'ignored', value: '?' },
			{ label: 'kiwi', value: '2' },
			{ label: 'fig', value: 1 },
		],
		paths: [null, 'lib/a.ts'],
	};

	const ui = await testRender(Host, {
		width: 44,
		height: 10,
		props: { view, theme: themes[0], shown: { data } },
	});

	onTestFinished(async () => ui.dispose());
	await ui.renderOnce();
	expect(ui.captureCharFrame().replace(/ +$/gm, '').trimEnd()).toBe(
		[
			'│ Info',
			'│ *plain* ::view(index=0)',
			'kiwi ████████████████████ 2',
			'fig  ██████████░░░░░░░░░░ 1',
			'█▁ 1–2',
			'└─ lib/',
			'   └─ a.ts',
		].join('\n'),
	);
});
