export const docs_copy = {
	title: 'Docs',
	description:
		'Run svarness in your project, try a first task and learn how to review changes.',
	nav_label: 'Docs',
	index: 'All docs',
	open_menu: 'Browse docs',
	on_this_page: 'On this page',
	adjacent: 'Reading order',
	previous: 'Previous',
	next: 'Next',
	source: 'Edit on GitHub',
	markdown: 'Markdown',
	/** Read out after a link to another site. */
	new_tab: ' (opens in a new tab)',
	search: {
		title: 'Search docs',
		submit: 'Search',
		description: 'Search the svarness docs and jump to the section.',
		placeholder: 'Search docs…',
		loading: 'Searching…',
		failed: 'Search unavailable. Reload the page to try again.',
		type: 'Search for a command, setting or phrase. Try:',
		suggestions: [
			'install',
			'--demo',
			'approvals',
			'keyboard shortcuts',
		],
		found: (count: number, more: boolean) => {
			if (count === 0)
				return 'No matches. Try fewer words or a different spelling.';

			if (more) return `Showing the best ${count} matches`;

			return count === 1
				? '1 matching doc'
				: `${count} matching docs`;
		},
	},
} as const;
