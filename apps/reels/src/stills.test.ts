import { readdirSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { reel_names, shapes } from './frames.ts';
import { reel_palettes } from './palette.ts';

const names = reel_names.flatMap((scene) =>
	shapes.map((shape) => `${scene}-${shape}`),
);

test('each reel has a recording in each shape', () => {
	const files = readdirSync(
		new URL('../recordings/', import.meta.url),
	);

	expect(files.sort()).toEqual(
		names.map((name) => `${name}.json`).sort(),
	);
});

test('the site has exactly one WebP per reel, shape and theme', () => {
	const folder = new URL(
		'../../site/src/lib/reels/',
		import.meta.url,
	);

	const files = readdirSync(folder).filter((file) =>
		file.endsWith('.webp'),
	);

	const expected = names.flatMap((name) =>
		reel_palettes.map(({ slug }) => `${name}-${slug}.webp`),
	);

	expect(files.sort()).toEqual(expected.sort());
});
