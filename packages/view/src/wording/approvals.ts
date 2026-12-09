export const approvals_group = {
	kind: 'group',
	key: 'approvals',
	label: 'Approvals',
	hint: 'Choose which actions wait for your review.',
} as const;

export const approval_fields = [
	{
		key: 'edit_mode',
		label: 'Edit mode',
		kind: 'choice',
		hint: 'Auto applies edits immediately; Ask reviews each one. Shift+Tab switches for this session only.',
		options: [
			{ value: 'auto', label: 'Auto-apply' },
			{ value: 'ask', label: 'Ask first' },
		],
	},
	{
		key: 'review_outside',
		label: 'Outside writes in Auto',
		kind: 'choice',
		hint: 'Ask still reviews each write. Changing this user policy requires approval; policy-file changes are always reviewed.',
		options: [
			{ value: 'on', label: 'Review first' },
			{ value: 'off', label: 'Apply without asking' },
		],
	},
	{
		key: 'shell_review',
		label: 'Shell review',
		kind: 'choice',
		hint: 'Follow the edit mode, also review destructive commands in Auto, or review all except allowlisted commands. Commands that name policy files always require review.',
		options: [
			{ value: 'mode', label: 'Follow edit mode' },
			{ value: 'destructive', label: 'Review destructive' },
			{ value: 'always', label: 'Always review' },
		],
	},
	{
		key: 'tool_review',
		label: 'Tool call review',
		kind: 'choice',
		hint: 'Calls to MCP and other extension tools in Ask mode: follow the edit mode, or run without asking. Tools that only read never wait.',
		options: [
			{ value: 'mode', label: 'Follow edit mode' },
			{ value: 'off', label: 'Run without asking' },
		],
	},
	{
		key: 'branch_prompt',
		label: 'Finished branch prompt',
		kind: 'choice',
		hint: "Off keeps the branch without merging or deleting it. Open the finished agent to review it later, or list kept branches with git branch --list 'agents/*'.",
		options: [
			{ value: 'on', label: 'Prompt' },
			{ value: 'off', label: 'Keep without prompting' },
		],
	},
	{
		key: 'tool_rounds',
		label: 'Tool rounds per turn',
		kind: 'choice',
		hint: 'Tool rounds before a turn pauses to ask "Continue?". Enter continues for as many again; Esc stops. Off never pauses: a looping model keeps spending until you stop it (Esc).',
		options: [
			...['25', '50', '100', '250', '500'].map((n) => ({
				value: n,
				label: n + ' rounds',
			})),
			{ value: 'off', label: 'Off' },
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

export type ApprovalValues = Record<ApprovalKey, string> & {
	outside_lock: string;
};

export const approval_title = 'Settings · Approvals';
