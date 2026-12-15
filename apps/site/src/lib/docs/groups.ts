/** Reading order for the index, sidebar, adjacent pages, search and llms.txt. */
export const doc_groups: readonly {
	readonly title: string;
	readonly slugs: readonly string[];
}[] = [
	{
		title: 'Start here',
		slugs: ['getting-started', 'examples'],
	},
	{
		title: 'Set up your workspace',
		slugs: ['providers', 'settings', 'trust', 'keys'],
	},
	{
		title: 'Send a request',
		slugs: ['commands', 'mentions', 'images', 'talk', 'queue'],
	},
	{
		title: 'Manage a session',
		slugs: [
			'sessions',
			'agents',
			'workflows',
			'software-factories',
			'ask-user',
			'compaction',
			'context-sidecar',
			'usage',
		],
	},
	{
		title: 'Review changes',
		slugs: ['file-edits', 'shell', 'sandboxes', 'undo-rewind-branch'],
	},
	{
		title: 'Inspect replies',
		slugs: [
			'thinking',
			'components',
			'widgets',
			'views',
			'observability',
		],
	},
	{
		title: 'Extend svarness',
		slugs: ['skills', 'custom-extensions', 'mcp', 'lsp', 'evals'],
	},
];
