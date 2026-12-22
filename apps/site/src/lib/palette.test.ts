import { expect, it } from 'vite-plus/test';
import { palette_actions, palette_results } from './palette.ts';
import { doc_sections } from './server/docs.ts';
import { site_themes } from './server/themes.ts';

const actions = palette_actions('pnpm', site_themes);

it('offers the current launcher, demo scenes and each theme as commands', () => {
	const matches = (query: string) =>
		palette_results(actions, [], query);

	expect(matches('security')[0]).toMatchObject({
		kind: 'page',
		href: '/security',
	});
	expect(matches('demo copy')).toMatchObject([
		{ command: 'pnpx svarness --demo' },
	]);
	expect(
		matches('demo').filter((item) => item.kind === 'demo'),
	).toMatchObject([
		{ label: 'File edits demo', href: '/?demo=showreel#showcase' },
		{ label: 'Extensions demo', href: '/?demo=extensions#showcase' },
		{ label: 'Components demo', href: '/?demo=components#showcase' },
		{ label: 'Views demo', href: '/?demo=views#showcase' },
		{ label: 'Pixel art demo', href: '/?demo=art#showcase' },
		{ label: 'Agents demo', href: '/?demo=agents#showcase' },
		{ label: 'Workflows demo', href: '/?demo=workflows#showcase' },
	]);
	expect(matches('theme').map((item) => item.label)).toEqual(
		site_themes.map((theme) => theme.name),
	);
});

it('links the matching section with search highlights instead of duplicating the guide', () => {
	const results = palette_results(
		actions,
		doc_sections,
		'getting started',
	);

	expect(
		results.filter((result) => result.label === 'Getting started'),
	).toHaveLength(1);
	expect(
		palette_results(actions, doc_sections, 'npx')[0],
	).toMatchObject({
		kind: 'doc',
		detail: 'Getting started',
	});
	expect(
		palette_results(
			actions,
			doc_sections,
			'trust and permissions',
		)[0],
	).toMatchObject({
		kind: 'doc',
		href: '/docs/settings?find=trust%20and%20permissions#trust-and-permissions',
	});
});
