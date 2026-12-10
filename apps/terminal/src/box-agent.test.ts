import { expect, test } from 'vite-plus/test';
import type { AgentContext } from '@svarness/model';
import { prompt_for } from './box-agent.ts';

const context = (): AgentContext => ({
	files: [],
	skills: [],
	warnings: [],
	cwd: '/home/me/app',
	home: '/home/me',
});

test('a local agent is told where the guardrails files are, a sandboxed agent that it cannot change them', () => {
	const [here, local] = prompt_for(
		undefined,
		context,
		'/home/me/app',
	);

	expect(here).toContain('/home/me/app/.svarness/guardrails.json');
	expect(here).toContain('change these files only when they ask');
	expect(local).toBe(context);

	const [there, boxed] = prompt_for(
		{ repo: '/home/me/app', root: '/work' },
		context,
		'/home/me/app',
	);

	expect(there).toContain('ordinary file in the sandbox');
	expect(there).not.toContain('/home/me');
	expect(there).toContain('not each shell command');
	expect(boxed().cwd).toBe('/work');
});
