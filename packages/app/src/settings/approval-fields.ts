export const approval_fields = [
	{
		key: 'project_trust',
		label: 'Project trust',
		kind: 'choice',
		hint: "Whether a folder's extensions load: ask once per folder, always, or never. /trust decides for this folder; --approve or --no-approve for one run.",
		options: [
			{ value: 'ask', label: 'Ask' },
			{ value: 'always', label: 'Always' },
			{ value: 'never', label: 'Never' },
		],
	},
] as const;

export type ApprovalKey = (typeof approval_fields)[number]['key'];
