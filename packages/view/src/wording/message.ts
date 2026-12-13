// The line that opens and closes the hidden part of a long message of your
// own: "38 more lines". The terminal puts an arrow before it; the twin's
// <summary> draws its own.
import { output_line_nouns } from './command.ts';

export const more_lines_text = (count: number) =>
	`${count} more ${count === 1 ? output_line_nouns.one : output_line_nouns.other}`;

// Beside the closed line, the ways to open it.
export const more_lines_hint = ' · click or ^T';

export const activity_field = {
	key: 'activity_display',
	label: 'Activity',
	kind: 'choice',
	hint: 'Show diffs, checks and diagnostics in full or open them individually. Commands, reads and skills stay visible.',
	options: [
		{ value: 'compact', label: 'Compact' },
		{ value: 'expanded', label: 'Expanded' },
	],
} as const;

export const reduce_motion_field = {
	key: 'reduce_motion',
	label: 'Reduce motion',
	kind: 'choice',
	hint: 'Skip animations on both screens without changing the splash or spinner settings. The browser also follows your system preference.',
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'on', label: 'On' },
	],
} as const;

export const read_label = (path: string, failed: boolean) =>
	`${failed ? 'Read failed' : 'Read'} ${path}`;
