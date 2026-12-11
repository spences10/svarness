import type { Field } from './settings.svelte.ts';

export type QueueChoice =
	| 'enter_reply'
	| 'steering_mode'
	| 'follow_up_mode';

// The rows of the settings panel for how waiting messages go out
// (docs/queue.md); they feed Conversation's queue_modes.
export const queue_fields: readonly Field[] = [
	{
		key: 'enter_reply',
		label: 'Enter during a reply',
		hint: 'Steer adds the message to the running turn at its next tool step; Queue sends it after the turn. Ctrl+Enter does the other one.',
		kind: 'choice',
		options: [
			{ value: 'steer', label: 'Steer' },
			{ value: 'queue', label: 'Queue' },
		],
	},
	{
		key: 'steering_mode',
		label: 'Steering delivery',
		hint: 'Messages that steer a reply. All joins every one waiting into one message at the next tool step; One at a time sends the oldest at each step.',
		kind: 'choice',
		options: [
			{ value: 'all', label: 'All together' },
			{ value: 'one-at-a-time', label: 'One at a time' },
		],
	},
	{
		key: 'follow_up_mode',
		label: 'Queue delivery',
		hint: 'Messages queued during a reply. One at a time sends one per turn; All joins every message waiting into one message after the turn. Commands always go alone.',
		kind: 'choice',
		options: [
			{ value: 'one-at-a-time', label: 'One at a time' },
			{ value: 'all', label: 'All together' },
		],
	},
];
