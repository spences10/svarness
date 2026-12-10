import { describe, expect, test } from 'vite-plus/test';
import type { CommandRun, CommandStatus } from '@svarness/core';
import {
	change_label,
	command_label,
	review_note,
} from './command.ts';
import { scope_label } from './format.ts';
import { key_hints } from './wording/keys.ts';
import { queue_when } from './queue.ts';
import { mode_label, status_words } from './status.ts';
import { thinking_label } from './thinking.ts';
import {
	after_reply_text,
	change_labels,
	command_failed_label,
	command_ran_label,
	command_status_labels,
	hidden_lines_text,
	next_tool_step_text,
	review_label,
	this_session_text,
	this_workspace_text,
} from './wording/index.ts';

const run = (
	status: CommandStatus,
	exit_code?: number,
): CommandRun => ({
	command: 'ls',
	cwd: '.',
	status,
	exit_code,
	output: '',
});

describe('wording is what the logic shows', () => {
	test('command labels', () => {
		expect(command_label(run('pending'))).toBe(
			command_status_labels.pending,
		);
		expect(command_label(run('done', 0))).toBe(command_ran_label);
		expect(command_label(run('done', 1))).toBe(command_failed_label);
	});

	test('change labels', () => {
		expect(change_label('applied', true)).toBe('Created');
		expect(change_label('applied', false)).toBe(
			change_labels.applied,
		);
	});

	test('review note', () => {
		expect(review_note({ outside: true })).toBe(
			' (outside the project · F2 → Approvals)',
		);
		expect(review_note({ reason: 'why' })).toBe(' (why)');
	});

	test('status words', () => {
		const idle = { phase: 'idle', reviewing: false } as const;

		expect(status_words(idle)).toBe('Ready');
		expect(status_words({ ...idle, reviewing: true })).toBe(
			'Review required',
		);
		expect(status_words({ ...idle, phase: 'replying' })).toBe(
			'Replying… Esc to stop',
		);
		expect(
			status_words({ ...idle, phase: 'checking', elapsed_ms: 4000 }),
		).toBe('Running check… 4s · Esc to stop');
		expect(mode_label(true)).toBe('Auto-apply edits');
		expect(mode_label(false)).toBe('Ask before edits');
	});

	test('queue, thinking and usage scope', () => {
		expect(queue_when('steer')).toBe(next_tool_step_text);
		expect(queue_when('message')).toBe(after_reply_text);
		expect(thinking_label(true, 4000)).toBe('Thinking… 4s');
		expect(thinking_label(false, 4000)).toBe('Thought for 4s');
		expect(scope_label('session')).toBe(this_session_text);
		expect(scope_label('workspace')).toBe(this_workspace_text);
	});

	test('the composer says which way the hidden lines are', () => {
		expect(hidden_lines_text(1, true)).toBe('↑ 1 more line');
		expect(hidden_lines_text(12, true)).toBe('↑ 12 more lines');
		expect(hidden_lines_text(3, false)).toBe('↓ 3 more lines');
	});
});

describe('key hints', () => {
	const states = [
		{ idle: true },
		{ idle: true, suggestion: true, pins: true },
		{ idle: false },
		{ idle: false, pins: true },
	];

	test('the terminal names every key, in the order it always has', () => {
		expect(key_hints('terminal', { idle: true })).toBe(
			'/ commands · ⇧Tab mode · ^T thinking · ^Z undo · F2 settings · ^C quit',
		);

		expect(
			key_hints('terminal', {
				idle: true,
				suggestion: true,
				pins: true,
			}),
		).toStartWith('Tab take suggestion · ^X unpin · / commands');

		expect(key_hints('terminal', { idle: false })).toBe(
			'Enter queue · ^Enter steer · Esc stop · / commands · ^T thinking · F2 settings',
		);
	});

	test('the browser twin names the keys it has, worded and ordered as the terminal does', () => {
		expect(key_hints('web', { idle: true })).toBe(
			'⇧Tab mode · ^Z undo · F2 settings',
		);

		expect(key_hints('web', { idle: false })).toBe(
			'Enter queue · ^Enter steer · Esc stop · F2 settings',
		);

		for (const state of states) {
			const terminal = key_hints('terminal', state).split(' · ');
			let from = 0;

			// Every hint the twin shows is the terminal's, in its order.
			for (const hint of key_hints('web', state)
				.split(' · ')
				.filter(Boolean)) {
				const at = terminal.indexOf(hint, from);

				expect(at).toBeGreaterThanOrEqual(from);
				from = at + 1;
			}
		}
	});
});

describe('review label', () => {
	test('names the agent and the reviews behind it', () => {
		expect(review_label(undefined, 0)).toBe('');
		expect(review_label(undefined, 2)).toBe('2 more waiting');
		expect(review_label('scout', 0)).toBe('Agent scout');
		expect(review_label('scout', 1)).toBe(
			'Agent scout · 1 more waiting',
		);
	});
});
