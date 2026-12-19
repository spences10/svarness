const together = { value: 'all', label: 'All together' } as const;

const single = {
	value: 'one-at-a-time',
	label: 'One at a time',
} as const;

export const queue_fields = [
	{
		key: 'steering_mode',
		label: 'Steering delivery',
		hint: 'Deliver steering messages together at the next tool step or one per step.',
		kind: 'choice',
		options: [together, single],
	},
	{
		key: 'follow_up_mode',
		label: 'Queue delivery',
		hint: 'After a reply, send queued messages one per turn or all together. Ctrl+Enter always sends them together. Commands run separately.',
		kind: 'choice',
		options: [single, together],
	},
] as const;
