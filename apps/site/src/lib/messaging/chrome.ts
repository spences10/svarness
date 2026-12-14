/** The words around every page: header, footer and controls. */
export const chrome_copy = {
	skip: 'Skip to content',
	home: 'svarness home',
	nav_label: 'Site',
	docs: 'Docs',
	about: 'About svarness',
	changelog: 'What’s new',
	github: 'GitHub',
	npm: 'npm',
	theme: {
		label: 'Theme',
		/** The app's themes, as the picker names them. */
		hint: 'The same themes as the app (F6 or /theme).',
	},
	copy: {
		label: 'Copy',
		done: 'Copied',
		failed: 'Copy failed',
	},
	footer: {
		licence: 'MIT licence',
		source: 'Source on GitHub',
		releases: 'Releases',
	},
	/** The small line above a share card's title. */
	card: {
		site: 'svarness',
		docs: 'docs',
		domain: 'svarness.com',
	},
	not_found: {
		title: 'Not found',
		body: 'Nothing lives at this address. The docs list every page.',
	},
} as const;
