export const compaction_fields = [
	{
		key: 'context_window',
		label: 'Context window',
		hint: 'Tokens available for input and reply for this provider and model. Applies on the next request. Blank restores the default. Larger contexts can cost more.',
		kind: 'text',
		placeholder: 'Model default',
	},
	{
		key: 'compaction',
		label: 'Compact automatically',
		hint: "Once fewer than this many tokens of the model's window are left, also in the middle of a turn, the model summarises the older conversation and the latest part stays as it is (see Keep when compacting). One extra request each time, billed for the turns it reads (see /usage). /compact does it now.",
		kind: 'choice',
		options: [
			{ value: 'pi', label: '16k left (default)' },
			{ value: '32768', label: '32k left' },
			{ value: '65536', label: '64k left' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'compaction_keep',
		label: 'Keep when compacting',
		hint: 'Recent tokens a compaction leaves as they are instead of summarising. A longer turn keeps its request and its latest tool calls. More keeps more detail, and leaves less room for the summary to free.',
		kind: 'choice',
		options: [
			{ value: 'pi', label: '20k kept (default)' },
			{ value: '10000', label: '10k kept' },
			{ value: '40000', label: '40k kept' },
			{ value: '80000', label: '80k kept' },
		],
	},
] as const;
