import { expect, test } from 'vite-plus/test';
import { check_log } from './check-log.ts';
import { themes } from './theme/palettes.ts';

const theme = themes[0];
const log = (output: string) => check_log(output, theme).full;

test('Vitest project labels reset foreground and background independently', () => {
	const { spans } = log(
		'\x1b[32m✓\x1b[39m \x1b[30m\x1b[46m core \x1b[49mfile\x1b[39m!',
	);

	expect(spans).toEqual([
		{ text: '✓', style: { fg: theme.success } },
		{ text: ' ' },
		{ text: ' core ', style: { fg: '#000000', bg: '#00bbbb' } },
		{ text: 'file', style: { fg: '#000000' } },
		{ text: '!' },
	]);
});

test('styles change in order, including resets within one sequence', () => {
	const { spans } = log(
		'\x1b[1;2;3;9ma\x1b[22mb\x1b[23;29mc\x1b[31;0;34md\x1b[me',
	);

	expect(spans[0].style).toEqual({
		fg: theme.muted,
		bold: true,
		italic: true,
		strike: true,
	});
	expect(spans[1].style).toMatchObject({
		bold: false,
		italic: true,
		strike: true,
	});
	expect(spans[1].style?.fg).toBeUndefined();
	expect(spans[2].style).toBeUndefined();
	expect(spans[3].style).toEqual({ fg: theme.accent });
	expect(spans[4].style).toBeUndefined();
});

test.each([
	['90;101', theme.muted, '#ff5555'],
	['33;44;58;2;1;31;49', theme.warning, theme.accent],
	['38;5;1;48;5;4', theme.danger, theme.accent],
	['38;5;67;48;5;255', '#5f87af', '#eeeeee'],
	['38;2;0;15;255;48;2;12;34;56', '#000fff', '#0c2238'],
])('foreground and background colours for %s', (codes, fg, bg) => {
	expect(log(`\u009b${codes}mtext`).spans[0].style).toEqual({
		fg,
		bg,
	});
});

test('cursor controls and link targets disappear without swallowing text', () => {
	expect(
		log('\x1b[Khello \x1b]8;;https://example.org\x07mom\x1b]8;;\x07'),
	).toEqual({
		text: 'hello mom',
		spans: [],
	});
});

test('invalid colour parameters do not become styles or hide subsequent text', () => {
	expect(
		log('\x1b[38;5;256ma\x1b[48;2;1;2mb\x1b[38;2;999;0;0mc'),
	).toEqual({
		text: 'abc',
		spans: [],
	});
});
