import { expect, it } from 'vite-plus/test';
import { palette_actions, palette_results } from './palette.ts';
import { doc_sections } from './server/docs.ts';
import { site_themes } from './server/themes.ts';

const actions = palette_actions('pnpm', site_themes);

it('offers the current launcher, demo scenes and each theme as commands', () => {
	const matches = (query: string) =>
		palette_results(actions, [], query);

	expect(matches('demo copy')).toMatchObject([
		{ command: 'pnpx svarness --demo' },
	]);
	expect(matches('file edits demo')).toMatchObject([
		{ href: '/?demo=showreel#showcase' },
	]);
	expect(matches('widgets demo')).toMatchObject([
		{ href: '/browser?demo=widgets#showcase' },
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
		palette_results(actions, doc_sections, 'approvals')[0],
	).toMatchObject({
		kind: 'doc',
		href: '/docs/settings?find=approvals#approvals',
	});
});
