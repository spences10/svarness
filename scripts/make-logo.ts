// Regenerates the svarness logo in assets/: SVGs with text converted to
// outlines (so they render without the fonts installed) and PNG renders.
// Needs JetBrains Mono installed: node scripts/make-logo.ts [out-dir]
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import opentype from 'opentype.js';

const font_dir =
	process.env.JETBRAINS_MONO_DIR ?? '/usr/share/fonts/TTF';

const load = (file: string) => {
	const bytes = readFileSync(join(font_dir, file));

	return opentype.parse(
		bytes.buffer.slice(
			bytes.byteOffset,
			bytes.byteOffset + bytes.length,
		),
	);
};

const fonts = {
	bold: load('JetBrainsMono-ExtraBold.ttf'),
	regular: load('JetBrainsMono-Regular.ttf'),
};

const colors = {
	bg: '#06040f',
	tile: '#19103a',
	border: '#9d4dff',
	pink: '#ff00cc',
	cyan: '#00eaff',
	lime: '#ccff00',
	white: '#fff7ff',
	glow: '#7df9ff',
	plus: '#ff5efc',
};

type Weight = keyof typeof fonts;

// opentype.js 2's toPathData can emit NaN while rounding; format it here.
const n = (v: number) => String(Math.round(v * 100) / 100);

function path_data(path: opentype.Path) {
	return path.commands
		.map((c) => {
			switch (c.type) {
				case 'M':
				case 'L':
					return `${c.type}${n(c.x)} ${n(c.y)}`;
				case 'Q':
					return `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`;
				case 'C':
					return `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`;
				default:
					return 'Z';
			}
		})
		.join('');
}

// Path data for text with its baseline at (x, y), and its advance width.
function run(
	text: string,
	weight: Weight,
	size: number,
	x: number,
	y: number,
	spacing = 0,
) {
	const font = fonts[weight];
	const scale = size / font.unitsPerEm;
	let cursor = x;
	const parts: string[] = [];

	for (const glyph of Array.from(text, (ch) =>
		font.charToGlyph(ch),
	)) {
		parts.push(path_data(glyph.getPath(cursor, y, size)));
		cursor += (glyph.advanceWidth ?? 0) * scale + spacing * size;
	}

	return {
		d: parts.filter(Boolean).join(' '),
		width: cursor - x - spacing * size,
	};
}

const glow = (id: string, color: string, std: number) =>
	`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">` +
	`<feGaussianBlur in="SourceGraphic" stdDeviation="${std}" result="b"/>` +
	`<feFlood flood-color="${color}" flood-opacity="0.9"/><feComposite in2="b" operator="in" result="g"/>` +
	`<feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;

// The `›s_` tile at the origin; compact drops the chevron for small sizes.
function icon(size: number, compact = false, glows = true) {
	const r = size * 0.19;
	const bw = Math.max(1, size * 0.012);

	const glyphs: [string, string][] = compact
		? [
				['s', colors.pink],
				['_', colors.lime],
			]
		: [
				['›', colors.cyan],
				['s', colors.pink],
				['_', colors.lime],
			];

	const fs = size * (compact ? 0.56 : 0.4);
	const sp = -0.05;

	const total = run(
		glyphs.map(([g]) => g).join(''),
		'bold',
		fs,
		0,
		0,
		sp,
	).width;

	let x = (size - total) / 2;
	const base = size / 2 + fs * 0.3;

	const parts = [
		`<rect x="${bw / 2}" y="${bw / 2}" width="${size - bw}" height="${size - bw}" rx="${r}" fill="${colors.tile}" stroke="${colors.border}" stroke-width="${bw}"/>`,
	];

	const defs: string[] = [];
	glyphs.forEach(([ch, color], i) => {
		const { d, width } = run(ch, 'bold', fs, x, base);

		if (glows) defs.push(glow(`g${i}`, color, size * 0.02));
		parts.push(
			`<path d="${d}" fill="${color}"${glows ? ` filter="url(#g${i})"` : ''}/>`,
		);
		x += width + sp * fs;
	});

	return (
		(defs.length ? `<defs>${defs.join('')}</defs>` : '') +
		parts.join('')
	);
}

// "sv" pink + "arness" white, a cyan underline and the tagline.
function wordmark(x: number, y: number, fs: number) {
	const sp = -0.045;
	const sv = run('sv', 'bold', fs, x, y, sp);

	const rest = run(
		'arness',
		'bold',
		fs,
		x + sv.width + sp * fs,
		y,
		sp,
	);

	const total = sv.width + sp * fs + rest.width;
	const uy = y + fs * 0.2;
	const ts = fs * 0.23;
	const ty = uy + fs * 0.06 + ts * 1.5;
	const a = run('svelte ', 'regular', ts, x, ty);
	const b = run('+', 'regular', ts, x + a.width, ty);
	const c = run(' harness', 'regular', ts, x + a.width + b.width, ty);

	const body =
		`<defs>${glow('gpink', colors.pink, fs * 0.08)}${glow('gcyan', colors.cyan, fs * 0.06)}</defs>` +
		`<path d="${sv.d}" fill="${colors.pink}" filter="url(#gpink)"/>` +
		`<path d="${rest.d}" fill="${colors.white}"/>` +
		`<rect x="${x}" y="${uy}" width="${total * 0.82}" height="${fs * 0.06}" rx="${fs * 0.03}" fill="${colors.cyan}" filter="url(#gcyan)"/>` +
		`<path d="${a.d}" fill="${colors.glow}"/><path d="${b.d}" fill="${colors.plus}"/><path d="${c.d}" fill="${colors.glow}"/>`;

	return { body, width: total, height: ty + ts * 0.3 };
}

const svg = (w: number, h: number, body: string, title: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;

const out = process.argv[2] ?? 'assets';

mkdirSync(out, { recursive: true });

const files: Record<string, string> = {};

files['icon.svg'] = svg(512, 512, icon(512), 'svarness');

files['favicon.svg'] = svg(32, 32, icon(32, true, false), 'svarness');

const pad = 40;

{
	const fs = 120;
	const w = wordmark(pad, pad + fs * 0.78, fs);
	files['wordmark.svg'] = svg(
		Math.round(w.width + pad * 2),
		Math.round(w.height + pad),
		`<rect width="100%" height="100%" rx="24" fill="${colors.bg}"/>${w.body}`,
		'svarness: svelte + harness',
	);
}

{
	const size = 200;
	const fs = 104;
	const gap = 48;
	const w = wordmark(pad + size + gap, pad + size / 2 + fs * 0.1, fs);
	files['lockup.svg'] = svg(
		Math.round(pad + size + gap + w.width + pad),
		size + pad * 2,
		`<rect width="100%" height="100%" rx="28" fill="${colors.bg}"/><g transform="translate(${pad},${pad})">${icon(size)}</g>${w.body}`,
		'svarness: svelte + harness',
	);
}

for (const [name, text] of Object.entries(files))
	writeFileSync(join(out, name), text);

const pngs: [string, string, number][] = [
	['icon.svg', 'icon-512.png', 512],
	['icon.svg', 'apple-touch-icon.png', 180],
	['favicon.svg', 'favicon-32.png', 32],
	['favicon.svg', 'favicon-16.png', 16],
	['lockup.svg', 'lockup.png', 1200],
	['wordmark.svg', 'wordmark.png', 1200],
];

for (const [from, to, width] of pngs)
	writeFileSync(
		join(out, to),
		new Resvg(files[from]!, {
			fitTo: { mode: 'width', value: width },
		})
			.render()
			.asPng(),
	);

console.log(
	`wrote ${Object.keys(files).length} SVGs and ${pngs.length} PNGs to ${out}`,
);
