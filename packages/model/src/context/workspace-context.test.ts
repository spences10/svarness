import { expect, test } from 'vite-plus/test';
import type { AgentContext } from './agent/context.ts';
import { workspace_context } from './workspace-context.ts';

const source: AgentContext = {
	cwd: '/home/me/repo',
	home: '/home/me',
	files: [
		{ path: '/home/me/repo/AGENTS.md', content: 'project' },
		{ path: '/home/me/.agents/AGENTS.md', content: 'user' },
	],
	skills: [
		{
			name: 'review',
			description: 'Review code',
			filePath: '/home/me/.agents/skills/review/SKILL.md',
			baseDir: '/home/me/.agents/skills/review',
			sourceInfo: { scope: 'user' },
			disableModelInvocation: false,
		},
	],
	warnings: ['host warning'],
};

const place = {
	repo: source.cwd,
	root: '/work',
	user_folder: 'user',
};

test('workspace context names only the paths actually copied', () => {
	const { copies } = workspace_context(source, place);
	expect(copies.map((file) => file.from)).toEqual([
		'/home/me/.agents/AGENTS.md',
		'/home/me/.agents/skills/review',
	]);

	const { context } = workspace_context(source, {
		...place,
		copied: new Set<string>(),
	});

	expect(context).toMatchObject({
		cwd: '/work',
		home: '/work',
		warnings: [],
		skills: [],
		files: [
			{ path: '/work/AGENTS.md' },
			{ path: '', content: 'user' },
		],
	});
	const copied = new Set(copies.map((file) => file.main));

	const mapped = workspace_context(source, {
		...place,
		copied,
	}).context;

	expect(mapped.files[1].path).toBe('/work/user/AGENTS.md');
	expect(mapped.skills[0].filePath).toBe(
		'/work/user/skills/review/SKILL.md',
	);
});
