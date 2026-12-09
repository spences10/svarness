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
		key: 'branch_prompt',
		label: 'Finished branch prompt',
		kind: 'choice',
		hint: "Off keeps the branch without merging or deleting it. Open the finished agent to review it later, or list kept branches with git branch --list 'agents/*'.",
		options: [
			{ value: 'on', label: 'Prompt' },
			{ value: 'off', label: 'Keep without prompting' },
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
