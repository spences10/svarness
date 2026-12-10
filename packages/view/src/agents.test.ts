import { expect, test } from 'vite-plus/test';
import {
	agent_completions,
	agent_row,
	agents_list_text,
	clamp_selection,
	step_selection,
} from './agents.ts';

const source = {
	name: 'fixer',
	status: 'running',
	finished: false,
};

test('a row shows the tool, else the latest status, else nothing', () => {
	expect(agent_row({ ...source, tool: 'read' }).detail).toBe('read');

	expect(
		agent_row({ ...source, tool: 'read', latest_status: 'half way' })
			.detail,
	).toBe('read');

	expect(
		agent_row({ ...source, latest_status: 'half way' }).detail,
	).toBe('half way');
	expect(agent_row(source).detail).toBe('');
	// Where its branch landed comes before what it last posted.
	expect(
		agent_row({
			...source,
			latest_status: 'done',
			landed: 'https://example.test/pr/1',
		}).detail,
	).toBe('https://example.test/pr/1');
	expect(agent_row(source)).not.toHaveProperty('branch');
	expect(
		agent_row({ ...source, branch: 'agents/fixer' }).branch,
	).toBe('agents/fixer');
});

test('arrows move the selection and leave at the top', () => {
	expect(step_selection(0, undefined, 'down')).toBeUndefined();
	expect(step_selection(3, undefined, 'down')).toBe(0);
	expect(step_selection(3, undefined, 'up')).toBeUndefined();
	expect(step_selection(3, 0, 'down')).toBe(1);
	expect(step_selection(3, 2, 'down')).toBe(2);
	expect(step_selection(3, 1, 'up')).toBe(0);
	expect(step_selection(3, 0, 'up')).toBeUndefined();
});

test('a selection stays on a row after the list shrinks', () => {
	expect(clamp_selection(2, 4)).toBe(1);
	expect(clamp_selection(0, 0)).toBeUndefined();
	expect(clamp_selection(2, undefined)).toBeUndefined();
});

test('the list text and completions follow the rows', () => {
	const rows = [
		agent_row({ ...source, branch: 'agents/fixer' }),
		agent_row({ ...source, name: 'docs', status: 'idle' }),
	];

	expect(agents_list_text(rows)).toBe(
		'fixer · running · branch agents/fixer\ndocs · idle',
	);
	expect(agents_list_text([])).toContain('agent_spawn');
	expect(agent_completions(rows, 'DO').map((r) => r.name)).toEqual([
		'docs',
	]);
	expect(agent_completions(rows, '')).toHaveLength(2);
});
