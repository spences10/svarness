import { doc_path } from './docs/links.ts';
import {
	search_docs,
	section_href,
	type DocSection,
} from './docs/search.ts';
import {
	chrome_copy,
	landing_copy,
	launch_command,
	type PackageManager,
} from './messaging.ts';
import type { SiteTheme } from './themes.ts';

type PaletteEntry = {
	label: string;
	detail: string;
} & (
	| {
			kind: 'page';
			href: string;
			icon: 'book' | 'code' | 'tag' | 'terminal' | 'index';
	  }
	| { kind: 'demo' | 'doc'; href: string }
	| { kind: 'copy'; command: string }
	| { kind: 'theme'; theme: SiteTheme }
);

const pages: PaletteEntry[] = [
	{
		label: 'Getting started',
		detail: 'Guide',
		kind: 'page',
		icon: 'book',
		href: doc_path('getting-started'),
	},
	{
		label: 'Practical examples',
		detail: 'Guide',
		kind: 'page',
		icon: 'code',
		href: doc_path('examples'),
	},
	{
		label: 'All docs',
		detail: 'Index',
		kind: 'page',
		icon: 'index',
		href: '/docs',
	},
	{
		label: chrome_copy.extensions,
		detail: 'Browse and install',
		kind: 'page',
		icon: 'terminal',
		href: '/extensions',
	},
	{
		label: chrome_copy.changelog,
		detail: 'Releases',
		kind: 'page',
		icon: 'tag',
		href: '/changelog',
	},
	{
		label: 'Release inventories',
		detail: 'SBOM, licences and integrity',
		kind: 'page',
		icon: 'tag',
		href: '/security/inventory',
	},
	{
		label: chrome_copy.security,
		detail: 'Privacy and vulnerability reporting',
		kind: 'page',
		icon: 'book',
		href: '/security',
	},
	{
		label: chrome_copy.about,
		detail: 'Overview',
		kind: 'page',
		icon: 'book',
		href: '/about',
	},
	{
		label: 'svarness',
		detail: 'Home',
		kind: 'page',
		icon: 'terminal',
		href: '/',
	},
];

export function palette_actions(
	manager: PackageManager,
	themes: readonly SiteTheme[],
): PaletteEntry[] {
	return [
		...pages,
		...['--demo', ''].map((args) => {
			const command = launch_command(manager, args);

			return {
				kind: 'copy' as const,
				label: args ? 'Copy demo command' : 'Copy run command',
				detail: command,
				command,
			};
		}),
		...landing_copy.home_demos.map(({ name, label }) => ({
			kind: 'demo' as const,
			label: `${label} demo`,
			detail: 'Home',
			href: `/?demo=${name}#showcase`,
		})),
		...themes.map((theme) => ({
			kind: 'theme' as const,
			label: theme.name,
			detail: 'Theme',
			theme,
		})),
	];
}

export function palette_results(
	actions: PaletteEntry[],
	sections: readonly DocSection[],
	input: string,
): PaletteEntry[] {
	const query = input.trim().toLowerCase();

	if (!query) return actions;

	const docs = search_docs(sections, query, 10);
	const words = query.split(/\s+/);

	const matched = actions.filter((action) => {
		if (
			action.kind === 'page' &&
			docs.some(
				({ section }) => doc_path(section.slug) === action.href,
			)
		)
			return false;
		const text = `${action.label} ${action.detail}`.toLowerCase();

		return words.every((word) => text.includes(word));
	});

	const results = docs.map(({ section }) => ({
		kind: 'doc' as const,
		label: section.heading || section.title,
		detail: section.heading ? section.title : 'Docs',
		href: section_href(section, query),
	}));

	return matched[0]?.kind === 'copy' && !query.includes('copy')
		? [...results, ...matched]
		: [...matched, ...results];
}
