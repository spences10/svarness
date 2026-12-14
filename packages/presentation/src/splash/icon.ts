// The svarness icon as light: the `›s_` tile of assets/icon.svg, on a
// square 512 across. The three characters are the icon's own outlines
// (JetBrains Mono ExtraBold, made by scripts/make-logo.ts), copied from
// that file so the splash needs no font; copy them again if it changes.
import type { ThemeData } from '../theme.ts';
import type { Point } from './light.ts';

// The colours of a theme the icon is lit in.
export type IconTheme = Pick<
	ThemeData,
	'surface' | 'border' | 'accent' | 'success' | 'syntax'
>;

// The icon's colours in a theme. Neon Afterglow gives the icon's own, as
// in scripts/make-logo.ts.
export const icon_colors = (theme: IconTheme) => ({
	tile: theme.surface,
	frame: theme.border,
	chevron: theme.syntax.function ?? theme.accent,
	letter: theme.accent,
	cursor: theme.success,
});

// The tile's rounded square, and how thick its frame is.
export const icon_tile = { side: 512, radius: 97.28, frame: 6.144 };

const outlines = {
	chevron:
		'M141.31 309.25L110.59 309.25L145.61 260.3L109.57 210.94L141.31 210.94L177.15 260.1L141.31 309.25',
	letter:
		'M260.3 319.49L251.29 319.49Q237.36 319.49 226.92 315.08Q216.47 310.68 210.64 302.9Q204.8 295.12 204.8 284.67L204.8 284.67L234.91 284.67Q234.91 290.41 239.21 293.27Q243.51 296.14 251.29 296.14L251.29 296.14L260.3 296.14Q268.7 296.14 273.31 293.27Q277.91 290.41 277.91 285.08L277.91 285.08Q277.91 279.96 274.23 277.61Q270.54 275.25 262.96 274.43L262.96 274.43L237.16 271.36Q222.21 269.52 214.22 260.2Q206.23 250.88 206.23 236.95L206.23 236.95Q206.23 202.75 250.06 202.75L250.06 202.75L259.69 202.75Q280.37 202.75 292.66 211.76Q304.95 220.77 304.95 235.93L304.95 235.93L274.84 235.93Q274.84 231.01 270.85 228.35Q266.85 225.69 259.69 225.69L259.69 225.69L250.06 225.69Q242.89 225.69 239.21 228.35Q235.52 231.01 235.52 235.72L235.52 235.72Q235.52 240.44 239.1 242.07Q242.69 243.71 249.24 244.53L249.24 244.53L273.82 247.6Q290.41 249.65 298.8 259.28Q307.2 268.9 307.2 284.67L307.2 284.67Q307.2 301.26 295.32 310.37Q283.44 319.49 260.3 319.49L260.3 319.49',
	cursor:
		'M417.79 351.23L319.49 351.23L319.49 322.56L417.79 322.56L417.79 351.23',
} as const;

// How many straight pieces a curve is cut into.
const curve_pieces = 6;

// An SVG path of M, L and Q commands as closed outlines of points.
function outline(path: string): Point[][] {
	const contours: Point[][] = [];

	for (const [, command, numbers] of path.matchAll(
		/([MLQ])([^MLQ]*)/g,
	)) {
		const [a, b, c, d] = numbers.trim().split(/\s+/).map(Number);

		if (command === 'M') contours.push([[a, b]]);
		const points = contours[contours.length - 1];

		if (command === 'L') points.push([a, b]);

		if (command !== 'Q') continue;
		const [x, y] = points[points.length - 1];

		for (let i = 1; i <= curve_pieces; i++) {
			const t = i / curve_pieces;
			const u = 1 - t;

			points.push([
				u * u * x + 2 * u * t * a + t * t * c,
				u * u * y + 2 * u * t * b + t * t * d,
			]);
		}
	}

	return contours;
}

// One lit part of the icon.
export type IconPart = {
	color: Exclude<keyof ReturnType<typeof icon_colors>, 'tile'>;
	paths: Point[][];
	// A line this thick along the paths; without it, the paths are
	// outlines and filled in.
	thickness?: number;
	// When it lights, in seconds.
	lights_at: number;
};

// A rounded square's outline, clockwise from the top left corner.
function rounded_square(side: number, radius: number): Point[] {
	const corner = (cx: number, cy: number, from: number) =>
		Array.from({ length: 10 }, (_, i): Point => {
			const angle = ((from + i * 10) * Math.PI) / 180;

			return [
				cx + radius * Math.cos(angle),
				cy + radius * Math.sin(angle),
			];
		});

	const far = side - radius;

	return [
		...corner(radius, radius, 180),
		...corner(far, radius, 270),
		...corner(far, far, 0),
		...corner(radius, far, 90),
		[0, radius],
	];
}

// The frame lights first, then each character in turn.
export const icon_parts: IconPart[] = [
	{
		color: 'frame',
		paths: [rounded_square(icon_tile.side, icon_tile.radius)],
		thickness: icon_tile.frame,
		lights_at: 0.1,
	},
	{
		color: 'chevron',
		paths: outline(outlines.chevron),
		lights_at: 0.45,
	},
	{
		color: 'letter',
		paths: outline(outlines.letter),
		lights_at: 0.65,
	},
	{
		color: 'cursor',
		paths: outline(outlines.cursor),
		lights_at: 0.85,
	},
];

// How long a part flickers before it holds steady, in seconds.
export const icon_flicker = 0.25;

// When the whole icon is lit.
export const icon_lit_by = 0.85 + icon_flicker;
