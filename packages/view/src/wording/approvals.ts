export const approvals_label = 'Approvals';

export const approval_fields = [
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
		hint: "Whether a folder's own files that start programs load (.svarness/mcp.json servers): ask once per folder, always, or never. /trust decides for this folder; --approve or --no-approve for one run.",
		options: [
			{ value: 'ask', label: 'Ask' },
			{ value: 'always', label: 'Always' },
			{ value: 'never', label: 'Never' },
		],
	},
	{
		key: 'ask_user',
		label: 'Questions from the model',
		kind: 'choice',
		hint: 'Off: ask_user answers at once that nobody is available, and the model chooses for itself.',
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

export type ApprovalKey = (typeof approval_fields)[number]['key'];

export const approval_field = (key: string | undefined) =>
	approval_fields.find((f) => f.key === key);

export type ApprovalValues = Record<ApprovalKey, string>;

export const approval_title = 'Settings · Approvals';
