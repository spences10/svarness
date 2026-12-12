import { reel_names, shapes } from '@svarness/reels/frames';
import { expect, test } from 'vite-plus/test';
import { reel_still, stills } from './reels.ts';
import { site_themes } from './server/themes.ts';

test('the site loads exactly one still per scene, shape and theme', () => {
	const expected = reel_names.flatMap((name) =>
		shapes.flatMap((shape) =>
			site_themes.map(({ slug }) => reel_still(name, shape, slug)),
		),
	);

	expect(Object.values(stills).sort()).toEqual(expected.sort());
});
