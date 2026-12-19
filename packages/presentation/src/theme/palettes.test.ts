import { syntax_tokens } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import {
	is_light,
	markup_colors,
	theme_vars,
	themes,
} from './palettes.ts';

function luminance(hex: string) {
	const n = parseInt(hex.slice(1), 16);

	const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(
		(byte) => {
			const channel = byte / 255;

			return channel <= 0.04045
				? channel / 12.92
				: ((channel + 0.055) / 1.055) ** 2.4;
		},
	);

	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const theme of themes) {
	test(`${theme.name} gives text 4.5:1 and borders 3:1 contrast on both surfaces`, () => {
		for (const surface of [theme.background, theme.surface]) {
			for (const key of [
				'text',
				'muted',
				'accent',
				'user',
				'warning',
				'success',
				'danger',
				'border',
			] as const) {
				const a = luminance(theme[key]),
					b = luminance(surface);

				expect(
					(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
				).toBeGreaterThanOrEqual(key === 'border' ? 3 : 4.5);
			}
		}
	});
}

for (const theme of themes) {
	test(`${theme.name} styles code without overriding the browser's monospace font`, () => {
		expect(theme.styles).toMatchObject({
			keyword: { italic: true },
			comment: { italic: true },
			function: { bold: true },
		});
		expect(theme_vars(theme)).toMatchObject({
			'--mono': 'monospace',
			'--font-weight': 'normal',
			'--ligatures': 'normal',
		});
	});

	test(`${theme.name} gives every syntax colour 4.5:1 contrast on both surfaces`, () => {
		for (const surface of [theme.background, theme.surface]) {
			for (const token of syntax_tokens) {
				const a = luminance(theme.syntax[token]),
					b = luminance(surface);

				expect(
					(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
				).toBeGreaterThanOrEqual(4.5);
			}
		}
	});
}

test('Neon Afterglow keeps the original link, list, quote and code colours independent', () => {
	const theme = themes.find(
		(theme) => theme.name === 'Neon Afterglow',
	);

	expect(theme).toBeDefined();
	expect(markup_colors(theme!)).toMatchObject({
		heading: '#ff00cc',
		link: '#00eaff',
		list: '#00eaff',
		code: '#ccff00',
	});
	expect(markup_colors(themes[0]).link).toBe(themes[0].accent);
});

test('the terminal theme becomes CSS variables', () => {
	const vars = theme_vars({
		name: 'T',
		background: '#000001',
		surface: '#000002',
		text: '#000003',
		muted: '#000004',
		accent: '#000005',
		border: '#000006',
		success: '#000007',
		warning: '#000008',
		danger: '#000009',
		user: '#00000a',
		syntax: { keyword: '#111111' },
		markup: { link: '#222222' },
	});

	expect(vars['--bg']).toBe('#000001');
	expect(vars['--accent']).toBe('#000005');
	expect(vars['--syntax-keyword']).toBe('#111111');
	expect(vars['--link']).toBe('#222222');
	expect(vars['--code']).toBe('#000008');
});

test('a theme can disable ligatures without choosing a font', () => {
	const vars = theme_vars({
		...themes[0],
		typography: { ligatures: false },
	});

	expect(vars).toMatchObject({
		'--mono': 'monospace',
		'--ligatures': 'none',
	});
});

test('switching to a plain theme resets browser typography', () => {
	const vars = theme_vars({
		...themes[0],
		typography: {
			family: 'Victor Mono',
			weight: 450,
			ligatures: false,
		},
	});

	expect(vars).toMatchObject({
		'--mono': '"Victor Mono", monospace',
		'--font-weight': '450',
		'--ligatures': 'none',
	});
	expect(theme_vars(themes[0])).toMatchObject({
		'--mono': 'monospace',
		'--font-weight': 'normal',
		'--ligatures': 'normal',
	});
});

test('light backgrounds are told apart from dark ones', () => {
	expect(is_light('#fffaf0')).toBe(true);
	expect(is_light('#101724')).toBe(false);
});
