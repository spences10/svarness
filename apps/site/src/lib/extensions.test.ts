import { expect, test } from 'vite-plus/test';
import { extension_cards, filter_cards } from './extensions.ts';
import { official_extensions } from './server/extensions.ts';

const community = {
	name: '@other/room-helper',
	description: 'Take meeting notes',
	displayName: 'Collaboration',
	publisher: 'sam',
	monthly: 42,
};

const cards = extension_cards(official_extensions(), [
	community,
	{
		name: '@svarness/collaboration',
		description: 'Rooms',
		publisher: 'spences10',
		monthly: 6,
	},
]);

const filter = (query: string) =>
	filter_cards(cards, new URLSearchParams(query));

test('a publisher link still shows the official guides when there is no npm data', () => {
	const guides = extension_cards(official_extensions(), []);
	expect(
		filter_cards(guides, new URLSearchParams('name=spences10')),
	).toEqual(guides);
});

test('an identical display name cannot confer official status or replace a multi-package install', () => {
	expect(filter('name=spences10&type=official')).toMatchObject([
		{
			packages: ['@svarness/collaboration', '@svarness/agents'],
			href: '/docs/agents#rooms',
		},
	]);
	expect(filter('q=NOTES&type=community')).toMatchObject([
		{
			name: 'Collaboration',
			packages: [community.name],
		},
	]);
	expect(filter('type=community&name=spences10')).toEqual([]);
	expect(filter('sort=downloads')[0].listing).toBe(community);
});
