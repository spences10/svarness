export const docs_copy = {
	title: 'Docs',
	description:
		'How svarness works: commands, keys, edit modes, guardrails, widgets, views, the browser twin and more.',
	nav_label: 'Docs',
	open_menu: 'Docs menu',
	filter: 'Filter docs',
	no_match: 'No docs match.',
	on_this_page: 'On this page',
	source: 'Edit on GitHub',
	markdown: 'Markdown',
	/** Read out after a link to another site. */
	new_tab: ' (opens in a new tab)',
	search: {
		title: 'Search',
		open: 'Search docs',
		description: 'Search the svarness docs and jump to the section.',
		placeholder: 'Search docs…',
		loading: 'Loading…',
		failed: 'Search could not be loaded.',
		type: 'Type what you are looking for.',
		found: (count: number, more: boolean) => {
			if (count === 0) return 'Nothing matches that.';

			if (more) return `The best ${count} docs`;

			return count === 1 ? '1 doc' : `${count} docs`;
		},
	},
} as const;
