import { readdirSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { theme_slugs } from '../../serve.ts';
import { reel_names, shapes } from './frames.ts';

test('the site has exactly one WebP per reel, shape and theme', () => {
	const folder = new URL(
		'../../../site/src/lib/reels/',
		import.meta.url,
	);

	const files = readdirSync(folder).filter((file) =>
		file.endsWith('.webp'),
	);

	const expected = reel_names.flatMap((scene) =>
		shapes.flatMap((shape) =>
			theme_slugs.map((theme) => `${scene}-${shape}-${theme}.webp`),
		),
	);

	expect(files.sort()).toEqual(expected.sort());
});
