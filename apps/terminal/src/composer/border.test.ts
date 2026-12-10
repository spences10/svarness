import type { AppServices } from '@svarness/app/services';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { name_label } from '@svarness/app/status';
import { string_width } from '@svarness/app/string-width';
import { Conversation } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import { frame_with, retry_frame_waits } from '../test/frames.ts';

test('the label is padded, cut to the room the title leaves, and hidden without room', () => {
	expect(name_label('', '', 80)).toBe('');
	expect(name_label('modular-app-features', '', 80)).toBe(
		'\u00a0modular-app-features\u00a0',
	);

	// The title takes the left of the rule: 'Replying… Esc to stop'.
	const cut = name_label(
		'modular-app-features',
		'Replying… Esc to stop',
		40,
	);

	expect(cut.startsWith('\u00a0modular')).toBe(true);
	expect(cut.endsWith('…\u00a0')).toBe(true);
	expect(string_width(cut)).toBeLessThanOrEqual(40 - 4 - 23 - 1);
	expect(name_label('modular-app-features', '', 8)).toBe('');
	expect(
		name_label('modular-app-features', 'Replying… Esc to stop', 30),
	).toBe('');

	// The lines the composer hides share the rule with the status.
	expect(
		string_width(
			name_label('modular-app-features', '↑ 12 more lines', 40) ?? '',
		),
	).toBeLessThanOrEqual(40 - 4 - 17 - 1);
});

function services(name: string): AppServices {
	// SAFETY: a render with no model reads only the name from the services.
	return { session_name: () => name } as AppServices;
}

// The app's composer, with `text` pasted into it. `pasted` is the frame the
// text landed in; tests that move the caret read a later one. `reply` is the
// model's answer, which a test can leave hanging to keep a turn running.
async function composer_app(
	width: number,
	name = '',
	text = '',
	height = 24,
	reply: () => Promise<void> = async () => {},
) {
	const chat = new Conversation({ model: { reply } });

	const ui = await testRender(App, {
		width,
		height,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			services: services(name),
			settings: new Settings(),
		},
	});

	retry_frame_waits(ui);
	await frame_with(ui, '╭');

	const last = text ? text.split('\n').at(-1) : '';

	if (text) {
		await ui.mockInput.pasteBracketedText(text);
		await frame_with(ui, last ?? '');
	}

	return {
		ui,
		close: () => {
			ui.renderer.destroy();
			chat.dispose();
		},
	};
}

// The composer's box: its top border's rule, the text of each line inside
// it, and how many rows it takes.
function composer_box(frame: string) {
	const lines = frame.split('\n');
	const top = lines.findIndex((line) => line.includes('╭'));
	const bottom = lines.findIndex((line) => line.includes('╰'));

	const inside = (line: string) =>
		line.slice(line.indexOf('│') + 1, line.lastIndexOf('│'));

	return {
		top: lines[top]?.trim() ?? '',
		body: lines
			.slice(top + 1, bottom)
			.map((line) => inside(line).trim()),
		height: bottom - top + 1,
	};
}

async function composer_top(width: number, name: string) {
	const { ui, close } = await composer_app(width, name);

	try {
		const frame = await frame_with(ui, '╭');

		return composer_box(frame).top;
	} finally {
		close();
	}
}

test('the session name sits at the right of the composer border, wide and narrow', async () => {
	const wide = await composer_top(84, 'modular-app-features');
	expect(wide).toMatch(/\u00a0modular-app-features\u00a0─*╮$/);

	const narrow = await composer_top(24, 'modular-app-features');
	expect(narrow).toContain('…');
	expect(narrow.endsWith('╮')).toBe(true);
	expect(string_width(narrow)).toBeLessThanOrEqual(24);

	const tiny = await composer_top(10, 'modular-app-features');
	expect(tiny).not.toContain('modular');
});

test('a session without a title shows nothing on the border', async () => {
	const top = await composer_top(84, '');
	expect(top).toMatch(/^╭─+╮$/);
});

test('an empty composer keeps its two lines and shows no gutter', async () => {
	const { ui, close } = await composer_app(
		60,
		'modular-app-features',
	);

	try {
		const { top, body, height } = composer_box(
			await frame_with(ui, '╭'),
		);

		expect(height).toBe(4);
		expect(top).not.toContain('more');
		expect(body.some((line) => /^\d/.test(line))).toBe(false);
	} finally {
		close();
	}
});

test('the box grows with the draft and numbers it past a few lines', async () => {
	const { ui, close } = await composer_app(60, '', 'aa\nbb\ncc\ndd');

	try {
		const { body, height } = composer_box(await frame_with(ui, 'dd'));

		// Four lines fit: the border row either side, and a number each.
		expect(height).toBe(4 + 2);
		expect(body).toEqual(['1 aa', '2 bb', '3 cc', '4 dd']);
	} finally {
		close();
	}
});

test('a long paste grows to a third of the terminal and counts the rest', async () => {
	const lines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);

	const { ui, close } = await composer_app(
		60,
		'dictation',
		lines.join('\n'),
	);

	try {
		const { top, body, height } = composer_box(
			await frame_with(ui, 'line 20'),
		);

		// Eight of the 24 rows, the two borders included.
		expect(height).toBe(8 + 2);
		expect(top).toContain('↑ 12 more lines');
		expect(top).toContain('dictation');

		// The caret is at the end, so the window holds the last eight lines,
		// numbered in the gutter.
		expect(body[0]).toBe('13 line 13');
		expect(body.at(-1)).toBe('20 line 20');
	} finally {
		close();
	}
});

test('a narrow border keeps the status and gives up the count, and the name with it', async () => {
	const { ui, close } = await composer_app(
		44,
		'modular-app-features',
		'',
		24,
		// A turn that never answers, so the status names Esc while the draft
		// sits in the box: the one time the status matters most.
		() => new Promise<void>(() => {}),
	);

	try {
		await ui.mockInput.typeText('question');
		ui.mockInput.pressEnter();
		await frame_with(ui, 'Replying…');
		await ui.mockInput.pasteBracketedText(
			Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join(
				'\n',
			),
		);

		const frame = await frame_with(ui, 'line 20');
		const { top } = composer_box(frame);
		const rule = frame.split('\n').find((line) => line.includes('╭'));

		// The border drops a whole title that does not fit rather than
		// clipping it, so the title is cut to what it draws: the frame still
		// fits the terminal, and the status survives the cut.
		expect(top).toContain('Replying…');
		expect(top).toContain('Esc to stop');
		expect(top).toContain('…');
		expect(top).not.toContain('more lines');

		// The status and the count take the whole rule, so the session name on
		// the right has no room and is left out.
		expect(top).not.toContain('modular');

		expect(string_width(rule ?? '')).toBeLessThanOrEqual(44);
	} finally {
		close();
	}
});

test('a wide border fits the status, the count and the session name', async () => {
	const { ui, close } = await composer_app(
		80,
		'modular-app-features',
		Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n'),
	);

	try {
		const { top } = composer_box(await frame_with(ui, 'line 20'));

		expect(top).toContain('↑ 12 more lines');
		expect(top).toContain('modular-app-features');
		expect(top).not.toContain('…');
	} finally {
		close();
	}
});

test('the count points down once the caret is back at the top', async () => {
	const lines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);
	const { ui, close } = await composer_app(60, '', lines.join('\n'));

	try {
		for (let press = 0; press < 30; press += 1)
			ui.mockInput.pressArrow('up');

		// The view scrolls while it paints, so the border follows a frame
		// later.
		const { top, body } = composer_box(
			await frame_with(ui, '↓ 12 more lines'),
		);

		expect(top).toContain('↓ 12 more lines');
		expect(body[0]).toBe('1 line 1');
	} finally {
		close();
	}
});

test('a resize wraps the draft again, so the count and the gutter follow', async () => {
	const lines = Array.from(
		{ length: 12 },
		(_, i) => `line ${i + 1} with enough words to wrap`,
	);

	const { ui, close } = await composer_app(60, '', lines.join('\n'));

	try {
		const wide = composer_box(await frame_with(ui, '↑ 4 more lines'));

		expect(wide.top).toContain('↑ 4 more lines');

		ui.resize(30, 24);

		const narrow = composer_box(
			await frame_with(ui, '↑ 16 more lines'),
		);

		expect(narrow.top).toContain('↑ 16 more lines');

		// Half the width doubles the rows; only the first row of a wrapped
		// line takes a number.
		expect(narrow.body[0]).toBe('9 line 9 with enough');
		expect(narrow.body[1]).toBe('words to wrap');
	} finally {
		close();
	}
});
