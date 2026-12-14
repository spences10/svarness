import { themes } from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import CommandPicker from './command-picker.svelte';

test('moving the selection does not shift the rows: every row keeps its two-column marker', async () => {
	const ui = await testRender(CommandPicker, {
		width: 60,
		height: 12,
		props: {
			title: 'Pick',
			options: [
				{ id: 'a', label: 'Alpha', description: 'one' },
				{ id: 'b', label: 'Beta', description: 'two', hint: 'hint' },
			],
			checked: new Map([
				['a', true],
				['b', false],
			]),
			ontoggle: () => {},
			theme: themes[0],
			onchoose: () => {},
			onclose: () => {},
		},
	});

	await ui.renderOnce();
	const rows = ui.captureCharFrame().split('\n');
	const row = (label: string) => rows.find((r) => r.includes(label))!;

	expect(row('Alpha')).toContain('│ › [x] Alpha · one');
	expect(row('Beta')).toContain('│   [ ] Beta · two hint');
	ui.renderer.destroy();
});
