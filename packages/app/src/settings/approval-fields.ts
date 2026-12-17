export const approval_preferences = [
	{
		key: 'branch_prompt',
		label: 'Finished branch',
		kind: 'choice',
		hint: "When an agent finishes with a branch: open a pull request for it, or ask once whether to merge it when none can be opened. Keep the branch does neither; git branch --list 'agents/*' lists kept branches.",
		options: [
			{ value: 'on', label: 'Pull request, else ask' },
			{ value: 'off', label: 'Keep the branch' },
		],
	},
	{
		key: 'project_trust',
		label: 'Project trust',
		kind: 'choice',
		hint: "Whether a folder's extensions and MCP servers load: ask once per folder, always, or never. /trust decides for this folder; --approve or --no-approve for one run.",
		options: [
			{ value: 'ask', label: 'Ask' },
			{ value: 'always', label: 'Always' },
			{ value: 'never', label: 'Never' },
		],
	},
	{
		key: 'ask_user',
		extension: 'ask-user',
		label: 'Questions from the model',
		kind: 'choice',
		hint: 'Off: the model is not offered the ask_user tool.',
		options: [
			{ value: 'on', label: 'Ask me' },
			{ value: 'off', label: 'Do not ask' },
		],
	},
	{
		key: 'sandbox_prompt',
		label: 'Left-over sandbox prompt',
		kind: 'choice',
		hint: 'Off: no panel at start for sandboxes this workspace left behind. They keep running and billing until /sandbox clean.',
		options: [
			{ value: 'on', label: 'Prompt' },
			{ value: 'off', label: 'Do not prompt' },
		],
	},
] as const;

export type ApprovalKey =
	(typeof approval_preferences)[number]['key'];

export const approval_fields = approval_preferences.filter(
	(field) => !('extension' in field),
);
