// Regenerates assets/readme-hero.png (2560x1280, the top of the README
// and the GitHub release notes) and assets/social-preview.png (the same
// picture at 1280x640). Text becomes outlines, as in make-logo.ts.
// Needs JetBrains Mono installed: node scripts/make-hero.ts [out-dir]
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	colors,
	glow,
	icon,
	run,
	svg,
	type Weight,
} from './logo-kit.ts';

const palette = {
	...colors,
	panel: '#0b0820',
	panel_border: '#473a72',
	muted: '#8a7fb5',
	red: '#ff174f',
	added: '#062a20',
};

const install_command = 'npx svarness';
const test_command = 'pnpm test';

type RunSpan = [text: string, color: string, weight?: Weight];

// One line of text at baseline y, as coloured runs that follow each other.
function styled_line(
	spans: RunSpan[],
	x: number,
	y: number,
	size: number,
	spacing = 0,
) {
	let cursor = x;
	const paths: string[] = [];

	for (const [text, color, weight = 'regular'] of spans) {
		const { d, width } = run(text, weight, size, cursor, y, spacing);
		paths.push(`<path d="${d}" fill="${color}"/>`);
		cursor += width + spacing * size;
	}

	return { body: paths.join(''), end: cursor - spacing * size };
}

const mono_text = (
	value: string,
	color: string,
	x: number,
	y: number,
	size = 30,
) => styled_line([[value, color]], x, y, size).body;

const dot = (x: number, y: number, color: string) =>
	`<circle cx="${x}" cy="${y}" r="7" fill="${color}"/>`;

const mono_width = (chars: number, size: number) =>
	chars * size * 0.6;

function left_column() {
	const parts: string[] = [];

	parts.push(
		`<defs>${glow('gtile', palette.border, 14)}</defs>` +
			`<g transform="translate(128,272)" filter="url(#gtile)">${icon(176)}</g>`,
	);

	const sv = styled_line(
		[['sv', palette.pink, 'sans700']],
		344,
		402,
		134,
		-0.045,
	);

	const rest = styled_line(
		[['arness', palette.white, 'sans700']],
		sv.end - 0.045 * 134,
		402,
		134,
		-0.045,
	);

	parts.push(
		`<defs>${glow('gsv', palette.pink, 9)}</defs><g filter="url(#gsv)">${sv.body}</g>${rest.body}`,
	);

	const headline = [
		'A coding harness built with Svelte,',
		'for your terminal and your browser.',
	];

	headline.forEach((words, i) => {
		parts.push(
			styled_line(
				[[words, palette.white, 'sans500']],
				128,
				549 + i * 72,
				51.6,
			).body,
		);
	});

	const description = [
		'Live components in replies, widgets that keep',
		'updating, views the model writes, and undo for every',
		'turn.',
	];

	description.forEach((words, i) => {
		parts.push(
			styled_line(
				[[words, palette.muted, 'sans400']],
				128,
				726 + i * 54,
				35.8,
			).body,
		);
	});

	const chip = Math.round(
		mono_width(2 + install_command.length, 40) + 88,
	);

	parts.push(
		`<rect x="129" y="897" width="${chip - 2}" height="110" rx="23" fill="${palette.tile}" stroke="${palette.border}" stroke-width="2"/>`,
		styled_line([['$', palette.cyan]], 172, 966, 40).body,
		mono_text(install_command, palette.white, 218, 966, 40),
	);

	return parts.join('');
}

const track = (x: number, y: number, width: number) =>
	`<rect x="${x}" y="${y}" width="${width}" height="36" fill="url(#dots)"/>`;

function panel() {
	const parts: string[] = [];
	const left = 1181;
	const top = 251;

	parts.push(
		`<defs><filter id="gpanel" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="40"/></filter>` +
			`<clipPath id="pclip"><rect x="${left}" y="${top}" width="1249" height="777" rx="34"/></clipPath>` +
			`<pattern id="dots" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="${palette.cyan}" opacity="0.7"/></pattern></defs>`,
		`<rect x="${left}" y="${top + 10}" width="1249" height="777" rx="34" fill="${palette.border}" opacity="0.2" filter="url(#gpanel)"/>`,
		`<rect x="${left}" y="${top}" width="1249" height="777" rx="34" fill="${palette.panel}"/>`,
		`<g clip-path="url(#pclip)"><rect x="${left}" y="${top}" width="1249" height="96" fill="${palette.tile}"/>` +
			`<rect x="${left}" y="345" width="1249" height="2" fill="${palette.panel_border}"/></g>`,
		`<rect x="${left}" y="${top}" width="1249" height="777" rx="34" fill="none" stroke="${palette.panel_border}" stroke-width="2"/>`,
	);

	const sep = ' · ';
	parts.push(
		styled_line(
			[
				['SVARNESS', palette.pink, 'bold'],
				[sep, palette.muted],
				['Auto-apply edits', palette.lime],
				[sep, palette.muted],
				[`check ${test_command}`, palette.muted],
			],
			1218,
			307,
			30,
		).body,
		mono_text('OpenAI', palette.muted, 2393 - mono_width(6, 30), 307),
	);

	parts.push(
		`<rect x="1222" y="385" width="4" height="46" fill="${palette.cyan}"/>`,
		mono_text(
			'fix the greeting and chart the tests',
			palette.white,
			1246,
			416,
		),
		styled_line(
			[
				['Fixing ', palette.white],
				['greet.ts', palette.lime],
				[' so it greets by name.', palette.white],
			],
			1222,
			486,
			30,
		).body,
		`<rect x="1222" y="524" width="1168" height="180" rx="20" fill="${palette.added}"/>`,
		dot(1259, 566, palette.lime),
		styled_line(
			[
				['Edited greet.ts +1 ', palette.lime],
				['-1', palette.red],
			],
			1288,
			576,
			30,
		).body,
		mono_text('-   return "Hello";', palette.red, 1252, 624),
		mono_text(
			'+   return `Hello, ${name}!`;',
			palette.lime,
			1252,
			670,
		),
		mono_text('Tests per package', palette.pink, 1222, 760),
	);

	const bars: [string, number, number, number, number][] = [
		['core', 36, 814, 785, 1475],
		['model', 28, 862, 833, 1440],
		['views', 110, 908, 879, 1708],
	];

	for (const [name, value, base, y, track_x] of bars) {
		const fill = Math.round((value / 110) * 360);
		parts.push(
			mono_text(name, palette.white, 1222, base),
			`<rect x="1348" y="${y}" width="${fill}" height="36" fill="${palette.cyan}"/>`,
			track(track_x, y, 1708 - track_x),
			mono_text(String(value), palette.white, 1727, base),
		);
	}

	parts.push(
		dot(1231, 968, palette.lime),
		mono_text(
			`live · check ${test_command} · passed 2s ago`,
			palette.lime,
			1260,
			977,
		),
	);

	return parts.join('');
}

const picture = svg(
	2560,
	1280,
	`<rect width="2560" height="1280" fill="${palette.bg}"/>${left_column()}${panel()}`,
	'svarness: A coding harness built with Svelte',
);

const assets_dir = process.argv[2] ?? 'assets';

mkdirSync(assets_dir, { recursive: true });

for (const [name, width] of [
	['readme-hero.png', 2560],
	['social-preview.png', 1280],
] as const)
	writeFileSync(
		join(assets_dir, name),
		new Resvg(picture, { fitTo: { mode: 'width', value: width } })
			.render()
			.asPng(),
	);

console.log(`wrote 2 PNGs to ${assets_dir}`);
