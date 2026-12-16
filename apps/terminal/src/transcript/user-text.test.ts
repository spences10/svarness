import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import { retry_frame_waits } from '../test/frames.ts';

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

	retry_frame_waits(ui);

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

				const opening = await ui.waitForFrame((s) =>
					s.includes('row 12'),
				);

				expect(opening).toContain('▼ 19 more lines');
				expect(opening).not.toContain('row 29');
				const open = await ui.waitForFrame((s) => s.includes('end'));
				expect(open).toContain('row 29');

				await ui.mockMouse.click(x, at);

				const closing = await ui.waitForFrame(
					(s) => !s.includes('end'),
				);

				expect(closing).toContain('▶ 19 more lines');
				expect(closing).toContain('row 12');

				const shut = await ui.waitForFrame(
					(s) => !s.includes('row 12'),
				);

				expect(shut).not.toContain('row 29');
			},
			true,
		);

		expect(closed).toContain('row 11');
		expect(closed).not.toContain('row 12');
		// 31 lines with "end", 12 shown.
		expect(closed).toContain('▶ 19 more lines');
	});

test('a blank line at the end of a fence is kept, and a lone carriage return is a mark', async () => {
	const frame = await frame_of('```\nfirst\n\n```\nafter\na\rb', 80);
	const lines = frame.split('\n').map((l) => l.trimEnd());
	const first = lines.findIndex((l) => l.includes('first'));

	// "first", the typed empty line inside the fence, then "after".
	expect(lines[first + 1].replace(/[│\s]/g, '')).toBe('');
	expect(lines.findIndex((l) => l.includes('after'))).toBe(first + 2);
	expect(frame).toContain('a␍b');
	expect(frame).not.toContain('\r');
});

test('Ctrl+T opens and closes the fold of every long message, and a click flips one', async () => {
	const rows = (name: string) =>
		Array.from({ length: 20 }, (_, i) => `${name}${i}`).join('\n');

	const chat = new Conversation({ model: { async reply() {} } });

	chat.restore([
		{ role: 'user', text: rows('aa') },
		{ role: 'assistant', text: 'between' },
		{ role: 'user', text: rows('bb') },
	]);

	const ui = await testRender(App, {
		width: 80,
		height: 80,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});

	retry_frame_waits(ui);

	try {
		const closed = await ui.waitForFrame((s) => s.includes('bb11'));

		expect(closed).not.toContain('aa12');
		expect(closed).not.toContain('bb12');
		expect(
			closed.match(/▶ 8 more lines · click or \^T/g),
		).toHaveLength(2);

		ui.mockInput.pressKey('t', { ctrl: true });

		const open = await ui.waitForFrame((s) => s.includes('bb19'));

		expect(open).toContain('aa19');
		expect(open.match(/▼ 8 more lines/g)).toHaveLength(2);
		expect(open).not.toContain('click or ^T');

		ui.mockInput.pressKey('t', { ctrl: true });
		await ui.waitForFrame((s) => !s.includes('bb19'));

		// A click flips only the message it is on.
		const lines = closed.split('\n');
		const at = lines.findIndex((l) => l.includes('more lines'));

		await ui.mockMouse.click(lines[at].indexOf('▶'), at);

		const one = await ui.waitForFrame((s) => s.includes('aa19'));

		expect(one).not.toContain('bb19');
		expect(one.match(/▶ 8 more lines/g)).toHaveLength(1);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('a message within the cap has no line that opens it', async () => {
	const frame = await frame_of('a\nb\nc', 80);

	expect(frame).not.toContain('more line');
});
