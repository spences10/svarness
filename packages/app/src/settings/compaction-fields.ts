import type { Field } from './settings.svelte.ts';

export type CompactionChoice = 'compaction' | 'compaction_keep';

// The compaction rows of the settings panel. What they become for a turn:
// compaction_settings (turn-settings.ts).
export const compaction_fields: readonly Field[] = [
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
		hint: "After a turn, once fewer than this many tokens of the model's window are left, the model summarises the older turns and the latest turns stay as they are (see Keep when compacting). One extra request each time, billed for the turns it reads (see /usage). /compact does it now.",
		kind: 'choice',
		options: [
			{ value: 'pi', label: '16k left (Pi default)' },
			{ value: '32768', label: '32k left' },
			{ value: '65536', label: '64k left' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'compaction_keep',
		label: 'Keep when compacting',
		hint: 'Recent tokens a compaction leaves as they are instead of summarising; the latest turn is always kept. More keeps more detail, and leaves less room for the summary to free.',
		kind: 'choice',
		options: [
			{ value: 'pi', label: '20k kept (Pi default)' },
			{ value: '10000', label: '10k kept' },
			{ value: '40000', label: '40k kept' },
			{ value: '80000', label: '80k kept' },
		],
	},
];
