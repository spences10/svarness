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
	hint: 'Fold skills, successful commands, diffs and diagnostics, or show them inline. Failures and file names stay visible.',
	options: [
		{ value: 'compact', label: 'Compact' },
		{ value: 'expanded', label: 'Expanded' },
	],
} as const;

// Read the first line written by packages/lsp/src/diagnostics.ts, including
// in saved replies. Leave unknown formats in full rather than losing a status.
export function diagnostics_summary(text: string) {
	const match =
		/^Checked (\d+) file\(s\): (\d+) with diagnostics, (\d+) clean(?:, (\d+) failed)?(?:, (\d+) incomplete \(not validated\))?\n\n/.exec(
			text,
		);

	if (!match) return undefined;
	const [, files, found, clean, failed, incomplete] = match;

	return [
		'Diagnostics',
		`${files} ${files === '1' ? 'file' : 'files'}`,
		found !== '0' && `${found} with diagnostics`,
		clean !== '0' && `${clean} clean`,
		failed && `${failed} failed`,
		incomplete && `${incomplete} incomplete`,
	]
		.filter(Boolean)
		.join(' · ');
}

export const activity_counts = (
	skills: number,
	commands: string,
	files: number,
) =>
	[
		skills && `${skills} ${skills === 1 ? 'skill' : 'skills'} loaded`,
		commands,
		files && `${files} ${files === 1 ? 'file' : 'files'} changed`,
	]
		.filter(Boolean)
		.join(' · ');
