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
	hint: 'Fold reads, skills, finished commands, diffs and diagnostics, or show them inline. Failures and edited paths stay visible.',
	options: [
		{ value: 'compact', label: 'Compact' },
		{ value: 'expanded', label: 'Expanded' },
	],
} as const;

export const read_label = (path: string, failed: boolean) =>
	`${failed ? 'Read failed' : 'Read'} ${path}`;

export function activity_counts(counts: {
	commands: number;
	edits: number;
	reads: number;
	skills: number;
	failed: number;
}) {
	const count = (n: number, noun: string) =>
		n && `${n} ${noun}${n === 1 ? '' : 's'}`;

	return [
		count(counts.commands, 'command'),
		count(counts.edits, 'edit'),
		count(counts.reads, 'read'),
		counts.skills && `${count(counts.skills, 'skill')} loaded`,
		counts.failed && `${counts.failed} failed`,
	]
		.filter(Boolean)
		.join(' · ');
}
