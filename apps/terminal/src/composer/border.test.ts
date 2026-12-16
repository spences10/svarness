import type { AppServices } from '@svarness/app/services';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { name_label } from '@svarness/app/status';
import { string_width } from '@svarness/app/string-width';
import { Conversation } from '@svarness/core';
import { execFileSync } from 'node:child_process';
import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';
import { frame_with, retry_frame_waits } from '../test/frames.ts';

test('the label is padded, cut to the room the title leaves, and hidden without room', () => {
	expect(name_label('', '', 80)).toBe('');
	expect(name_label('modular-app-features', '', 80)).toBe(
		'\u00a0modular-app-features\u00a0',
	);

	const status = 'Working… 12s';
	const cut = name_label('modular-app-features', status, 30);

	expect(cut.startsWith('\u00a0modular')).toBe(true);
	expect(cut.endsWith('…\u00a0')).toBe(true);
	expect(string_width(cut)).toBeLessThanOrEqual(30 - 4 - 14 - 1);
	expect(name_label('modular-app-features', '', 8)).toBe('');
	expect(name_label('modular-app-features', status, 20)).toBe('');

	// The lines the composer hides share the rule with the status.
	expect(
		string_width(
			name_label('modular-app-features', '↑ 12 more lines', 40) ?? '',
		),
	).toBeLessThanOrEqual(40 - 4 - 17 - 1);
});

function services(name: string, workspace = ''): AppServices {
	// SAFETY: this fixture reads only the session name and workspace.
	return { workspace, session_name: () => name } as AppServices;
}

// The app's composer, with `text` pasted into it. `pasted` is the frame the
// text landed in; tests that move the caret read a later one. `reply` is the
// model's answer, which a test can leave hanging to keep a turn running.
async function composer_app(
	width: number,
	name = '',
	text = '',
	workspace = '',
	reply: () => Promise<void> = async () => {},
) {
	const chat = new Conversation({ model: { reply } });
	const settings = new Settings();

	const ui = await testRender(App, {
		width,
		height: 24,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			services: services(name, workspace),
			settings,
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
		settings,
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

function init_git(cwd: string) {
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd });

	git('init', '-q', '-b', 'main');

	return git;
}

test('the bottom border follows Git switches and clips long branches without moving the draft', async () => {
	using repo = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-branch-'),
	);

	const git = init_git(repo.path);

	const { ui, settings, close } = await composer_app(
		84,
		'Review',
		'draft',
		repo.path,
	);

	try {
		const wide = await frame_with(ui, '⎇\u00a0main');
		expect(wide).toMatch(/╰─\s⎇\smain\s─+╯/);
		expect(composer_box(wide).top).toContain('Review');
		git('switch', '-q', '-c', 'feature/a-long-branch-name');
		await frame_with(ui, '⎇\u00a0feature/a-long-branch-name');
		ui.resize(24, 24);

		const narrow = await ui.waitForFrame((frame) =>
			/╰─\s⎇\sfeature\/.*…\s─+╯/.test(frame),
		);

		expect(composer_box(narrow)).toMatchObject({
			height: 4,
			body: ['draft', ''],
		});
		git('switch', '-q', '-c', 'next');
		await frame_with(ui, '⎇\u00a0next');
		ui.resize(84, 24);
		writeFileSync(join(repo.path, 'one'), 'staged');
		git('add', 'one');
		await frame_with(ui, 'next\u00a0●1');
		writeFileSync(join(repo.path, 'one'), 'edited');
		writeFileSync(join(repo.path, 'two'), 'untracked');
		settings.preview_theme = 'Neon Afterglow';
		const summary = '⎇\u00a0next\u00a0±1\u00a0●1\u00a0?1';
		await frame_with(ui, summary);

		const indicator = ui
			.captureSpans()
			.lines.flatMap((line) => line.spans)
			.find((span) => span.text.includes(summary));

		expect(indicator?.fg.toInts()).toEqual(
			RGBA.fromHex(settings.active_theme.accent).toInts(),
		);
		git('add', '-A');
		const staged = await frame_with(ui, 'next\u00a0●2');
		expect(staged).not.toContain('?1');
	} finally {
		close();
	}
});

test('Git diff combines staged and unstaged edits and can stay visible without Git status', async () => {
	using repo = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-diff-'),
	);

	const git = init_git(repo.path);
	const file = join(repo.path, 'tracked');
	writeFileSync(file, 'old\n');
	git('add', 'tracked');
	git(
		'-c',
		'user.name=t',
		'-c',
		'user.email=t@t',
		'-c',
		'commit.gpgsign=false',
		'commit',
		'-qm',
		'fixture',
	);
	writeFileSync(file, 'staged\n');
	git('add', 'tracked');
	writeFileSync(file, 'staged\nmore\n');

	const { ui, settings, close } = await composer_app(
		84,
		'',
		'draft',
		repo.path,
	);

	try {
		const before = await frame_with(ui, '±1\u00a0●1');
		expect(before).not.toContain('+2');
		settings.set('git_status', 'muted');
		settings.set('git_diff', 'colour');
		await frame_with(ui, 'main\u00a0±1\u00a0●1\u00a0+2\u00a0-1');

		const ink = (text: string) =>
			ui
				.captureSpans()
				.lines.flatMap((line) => line.spans)
				.find((span) => span.text.includes(text))
				?.fg.toInts();

		const theme = settings.active_theme;
		expect(ink('⎇')).toEqual(RGBA.fromHex(theme.muted).toInts());
		expect(ink('+2')).toEqual(RGBA.fromHex(theme.success).toInts());
		expect(ink('-1')).toEqual(RGBA.fromHex(theme.danger).toInts());
		settings.set('git_status', 'off');
		settings.set('git_diff', 'plain');
		ui.resize(24, 24);
		await ui.waitForFrame((s) => /╰─\s\+2\s-1\s─+╯/.test(s));
		expect(ink('+2')).toEqual(RGBA.fromHex(theme.text).toInts());
		settings.set('git_diff', 'off');
		const hidden = await ui.waitForFrame((s) => /╰─+╯/.test(s));
		expect(hidden).toContain('draft');
	} finally {
		close();
	}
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
	const { ui, close } = await composer_app(60, '', 'aa\nbb\ncc');

	try {
		const short = composer_box(await frame_with(ui, 'cc'));
		expect(short.body).toEqual(['aa', 'bb', 'cc']);
		await ui.mockInput.pasteBracketedText('\ndd');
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

		for (let i = 1; i < lines.length; i++)
			ui.mockInput.pressArrow('up');

		const start = composer_box(
			await frame_with(ui, '↓ 12 more lines'),
		);

		expect(start.top).toContain('↓ 12 more lines');
		expect(start.body[0]).toBe('1 line 1');
	} finally {
		close();
	}
});

test('a narrow border fits the timer and hidden line count during a reply', async () => {
	const { ui, close } = await composer_app(
		44,
		'modular-app-features',
		'',
		'',
		() => new Promise<void>(() => {}),
	);

	try {
		await ui.mockInput.typeText('question');
		ui.mockInput.pressEnter();
		await frame_with(ui, 'Working…');
		await ui.mockInput.pasteBracketedText(
			Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join(
				'\n',
			),
		);

		const frame = await frame_with(ui, 'line 20');
		const { top } = composer_box(frame);
		const rule = frame.split('\n').find((line) => line.includes('╭'));

		expect(top).toMatch(/Working… \d+s · ↑ \d+ more lines/);
		expect(frame).toContain('Esc stop');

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
