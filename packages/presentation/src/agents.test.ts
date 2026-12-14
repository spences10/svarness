import { expect, test } from 'vite-plus/test';
import {
	agent_completions,
	agent_row,
	agent_rows,
} from './agents.ts';

const source = {
	name: 'fixer',
	status: 'running',
	finished: false,
} as const;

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

test('agents waiting for an answer come first; idle agents are not labelled as blocked', () => {
	const rows = agent_rows([
		source,
		{ ...source, name: 'idle', status: 'idle' },
		{ ...source, name: 'question', tool: 'ask_user' },
	]);

	expect(rows.map((row) => [row.name, row.status])).toEqual([
		['question', 'needs input'],
		['fixer', 'running'],
		['idle', 'idle'],
	]);
});

test('name completions follow the rows', () => {
	const rows = [
		agent_row({ ...source, branch: 'agents/fixer' }),
		agent_row({ ...source, name: 'docs', status: 'idle' }),
	];

	expect(agent_completions(rows, 'DO').map((r) => r.name)).toEqual([
		'docs',
	]);
	expect(agent_completions(rows, '')).toHaveLength(2);
});
