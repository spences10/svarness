import type { ExtensionContext } from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import { agents_command } from './extension.ts';

const complete = agents_command.get_argument_completions!;
const live = { name: 'fixer', status: 'running', detail: 'read' };
const saved = { name: 'Docs', status: 'ended', detail: '' };

test('/agents follows the current picker order across roster and session changes', () => {
	let rows = [live, saved];
	const context = { agent_rows: () => rows };
	expect(complete('', context)).toEqual([
		{ id: 'fixer', label: 'fixer', description: 'running · read' },
		{ id: 'Docs', label: 'Docs', description: 'ended' },
	]);
	expect(complete('Fi', context)).toMatchObject([{ id: 'fixer' }]);
	expect(complete('ixe', context)).toEqual([]);
	expect(complete('fixer', context)).toEqual([]);
	rows = [saved];
	expect(complete('f', context)).toEqual([]);
	rows = [];
	expect(complete('', context)).toEqual([]);
	expect(complete('')).toEqual([]);
});

test('/agents opens the selected saved name after the command finishes', () => {
	const [choice] = complete('do', { agent_rows: () => [saved] });
	const open_agents: ExtensionContext['ui']['open_agents'] = vi.fn();
	let finish!: () => void;
	void agents_command.run(choice.id, {
		ui: { open_agents },
		after_command(callback) {
			finish = callback;
		},
	} as ExtensionContext);
	expect(open_agents).not.toHaveBeenCalled();
	finish();
	expect(open_agents).toHaveBeenCalledWith('Docs');
});
