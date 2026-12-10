import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { Settings } from './settings.svelte.ts';

async function frame_of(
	text: string,
	width: number,
	height = 40,
	until = (s: string) => s.includes('end'),
	act?: (
		ui: Awaited<ReturnType<typeof testRender>>,
		first: string,
	) => Promise<void>,
	capped = false,
) {
	const chat = new Conversation({ model: { async reply() {} } });

	const settings = new Settings();

	// The cap is the Inline diff setting; only the cap tests keep it.
	if (!capped) settings.diff_lines = '0';

	chat.restore([{ role: 'user', text: text + '\nend' }]);

	const ui = await testRender(App, {
		width,
		height,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings,
		},
	});

	try {
		const first = await ui.waitForFrame(until);

		await act?.(ui, first);

		return first;
	} finally {
		await ui.dispose();
		chat.dispose();
	}
}

// Typed text that the reply's markdown would turn into something else. Each
// line must appear as typed, in a narrow and a wide terminal.
const typed = [
	'    ::command(id=1)',
	'    :::callout(kind=warning)',
	'~~~',
	'::widget(id=1)',
	'std::vec[0] and x:y[1] and a :b[c] d',
	'import x from "y"',
	'# comment __init__ "_x_" *files*',
	'[1]: http://a.com',
	'C:\\*\\_x \\\\server',
	'{#if a}hi{/if} <b>x</b>',
	'[x](javascript:alert(1))',
	'one',
	'',
	'',
	'two',
];

for (const width of [60, 110])
	test(`your own message is shown as typed, and starts nothing (${width} columns)`, async () => {
		const frame = await frame_of(typed.join('\n'), width);
		const lines = frame.split('\n').map((l) => l.trimEnd());

		for (const line of typed.filter((l) => l.trim()))
			expect(lines.some((l) => l.includes(line))).toBe(true);

		// Blank lines stay: two between "one" and "two".
		const one = lines.findIndex((l) => l.includes('one'));

		expect(lines[one + 3]).toContain('two');

		expect(frame).not.toContain('⚠');
		expect(frame).not.toContain('Warning');
	});

test('fences and inline code are code; a fence keeps its language', async () => {
	const frame = await frame_of(
		'run `pnpm test` *now*\n```ts\nlet x = 1;\n```\n~~~\nplain\n~~~',
		80,
	);

	expect(frame).toContain('run pnpm test *now*');
	expect(frame).toContain('ts');
	expect(frame).toContain('let x = 1;');
	expect(frame).toContain('~~~');
	expect(frame).not.toContain('```');
});

for (const width of [50, 110])
	test(`a long message shows its first lines, and the line that counts the rest opens and closes it (${width} columns)`, async () => {
		const text = Array.from(
			{ length: 30 },
			(_, i) => `row ${i}`,
		).join('\n');

		const wait = (s: string) => s.includes('more lines');

		const closed = await frame_of(
			text,
			width,
			60,
			wait,
			async (ui, first) => {
				const lines = first.split('\n');
				const at = lines.findIndex((l) => l.includes('more lines'));
				const x = lines[at].indexOf('▶');

				await ui.mockMouse.click(x, at);

				const open = await ui.waitForFrame((s) => s.includes('▼'));

				expect(open).toContain('▼ 19 more lines');
				expect(open).toContain('row 29');
				expect(open).toContain('end');

				await ui.mockMouse.click(x, at);

				const shut = await ui.waitForFrame((s) => s.includes('▶'));

				expect(shut).not.toContain('row 29');
			},
			true,
		);

		expect(closed).toContain('row 11');
		expect(closed).not.toContain('row 12');
		// 31 lines with "end", 12 shown.
		expect(closed).toContain('▶ 19 more lines');
	});

test('a message within the cap has no line that opens it', async () => {
	const frame = await frame_of('a\nb\nc', 80);

	expect(frame).not.toContain('more line');
});
