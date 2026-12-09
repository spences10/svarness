import type { Field } from './settings.svelte.ts';

export type QueueChoice = 'steering_mode' | 'follow_up_mode';

// The rows of the settings panel for how waiting messages go out
// (docs/queue.md); they feed Conversation's queue_modes.
export const queue_fields: readonly Field[] = [
	{
		key: 'steering_mode',
		label: 'Steering delivery',
		hint: 'Ctrl+Enter messages sent during a reply. All joins every one waiting into one message at the next tool step; One at a time sends the oldest at each step.',
		kind: 'choice',
		options: [
			{ value: 'all', label: 'All together' },
			{ value: 'one-at-a-time', label: 'One at a time' },
		],
	},
	{
		key: 'follow_up_mode',
		label: 'Queue delivery',
		hint: 'Enter messages queued during a reply. One at a time sends one per turn; All joins every message waiting into one message after the turn. Commands always go alone.',
		kind: 'choice',
		options: [
			{ value: 'one-at-a-time', label: 'One at a time' },
			{ value: 'all', label: 'All together' },
		],
	},
];
