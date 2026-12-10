import type { CommandRun } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import {
	command_one_line,
	cut_to,
	opens_failed,
	output_line_count,
	output_summary,
} from './command.ts';

const run = (over: Partial<CommandRun>): CommandRun => ({
	command: 'ls',
	cwd: '/work',
	status: 'done',
	exit_code: 0,
	output: '',
	...over,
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

	expect(cut_to('abcdef', 6)).toBe('abcdef');
	expect(cut_to('abcdefg', 6)).toBe('abcde…');
	expect(opens_failed(run({ exit_code: 1 }))).toBe(true);
	expect(opens_failed(run({}))).toBe(false);
});
