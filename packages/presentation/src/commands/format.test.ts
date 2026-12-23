import type { CommandRun } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import {
	change_label,
	command_label,
	command_one_line,
	opens_failed,
	output_heading,
	output_line_count,
	output_summary,
} from './format.ts';

const run = (over: Partial<CommandRun>): CommandRun => ({
	command: 'ls',
	cwd: '/work',
	status: 'done',
	exit_code: 0,
	output: '',
	...over,
});

test('command labels distinguish exit codes and saved review states', () => {
	expect(command_label(run({ status: 'pending' }))).toBe(
		'Awaiting review',
	);
	expect(command_label(run({ status: 'declined' }))).toBe('Declined');
	expect(command_label(run({}))).toBe('Ran');
	expect(command_label(run({ exit_code: 1 }))).toBe('Failed');
});

test('change labels distinguish new files, edits and saved review states', () => {
	expect(change_label('applied', true)).toBe('Created');
	expect(change_label('applied', false)).toBe('Edited');
	expect(change_label('declined', false)).toBe('Declined');
	expect(change_label('blocked', true)).toBe('Blocked by a rule');
});

test('the output fold counts lines, not the closing newline, and says live while running', () => {
	expect(output_line_count('')).toBe(0);
	expect(output_line_count('a\n')).toBe(1);
	expect(output_line_count('a\nb\nc\n')).toBe(3);
	expect(output_summary(run({ output: 'a\n' }))).toBe(
		'Output (1 line)',
	);

	expect(output_summary(run({ output: 'a\nb\n' }))).toBe(
		'Output (2 lines)',
	);

	expect(
		output_summary(run({ output: 'a\n', status: 'running' })),
	).toBe('Output (live)');
});

test('a command is cut to one line with an ellipsis; a failed one opens', () => {
	expect(command_one_line('git commit \\\n  -m "x"')).toBe(
		'git commit \\ -m "x"',
	);

	const measure = (text: string) =>
		text.replaceAll('👩‍💻', 'xx').length;

	const command = run({ command: 'ab👩‍💻cd' });

	const heading = (room: number) =>
		output_heading(command, {
			room,
			measure,
			open: false,
			marker: '› ',
			latest: true,
			theme: { muted: '#888888' },
		})
			.map((span) => span.text)
			.join('');

	expect(heading(27)).toBe('Ran $ ab👩‍💻cd  exit 0   ^O');
	expect(heading(26)).toBe('Ran $ ab👩‍💻…  exit 0   ^O');
	expect(heading(25)).toBe('Ran $ ab…  exit 0   ^O');
	expect(opens_failed(run({ exit_code: 1 }))).toBe(true);
	expect(opens_failed(run({}))).toBe(false);
});
