/**
 * The groups the docs are listed in, and their order: the sidebar,
 * search, the docs index and llms.txt. Every published doc is in one
 * (src/lib/server/docs.test.ts).
 */
export const doc_groups: readonly {
	readonly title: string;
	readonly slugs: readonly string[];
}[] = [
	{
		title: 'Start',
		slugs: ['providers', 'commands', 'keys', 'settings'],
	},
	{
		title: 'The conversation',
		slugs: [
			'components',
			'mentions',
			'images',
			'talk',
			'ask-user',
			'agents',
			'thinking',
			'queue',
			'sessions',
			'undo-rewind-branch',
			'compaction',
		],
	},
	{
		title: 'Changes and safety',
		slugs: [
			'edit-modes',
			'shell',
			'guardrails',
			'sandboxes',
			'rules',
			'check',
			'lsp',
			'mcp',
			'trust',
		],
	},
	{
		title: 'Live and beside',
		slugs: [
			'widgets',
			'views',
			'web',
			'skills',
			'usage',
			'observability',
			'evals',
			'context-sidecar',
		],
	},
];
