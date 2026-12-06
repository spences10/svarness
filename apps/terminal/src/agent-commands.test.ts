import { Conversation, type AgentInfo } from '@svarness/core';
import { expect, test } from 'bun:test';
import { skills_text, context_text } from './agent-commands';
import { command_of, run_command } from './commands';
import type { AppServices } from './services';
import { Settings } from './settings.svelte';

const info: AgentInfo = {
	files: [{ path: '/work/AGENTS.md', bytes: 120 }],
	skills: [
		{
			name: 'release',
			description: 'Cut a release.',
			path: '/work/.agents/skills/release/SKILL.md',
			scope: 'project',
			hidden: false,
		},
		{
			name: 'deploy',
			description: 'Ship it.',
			path: '/home/u/.agents/skills/deploy/SKILL.md',
			scope: 'user',
			hidden: true,
		},
	],
	warnings: ['bad.md: description is required'],
};

// SAFETY: /skills and /context read only agent_info from the services.
const services = { agent_info: () => info } as AppServices;

async function ask(text: string, chat: Conversation) {
	const result = await run_command(
		text,
		chat,
		new Settings(),
		services,
	);

	return result.kind === 'message' ? result.text : '';
}

test('/skills lists skills, their source and which were loaded this session', async () => {
	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'skill', name: 'release' });
			},
		},
	});

	expect(await ask('/skills', chat)).toContain('0 loaded');
	await chat.send('go');
	const text = await ask('/skills', chat);
	expect(text).toContain('2 found, 1 loaded this session');
	expect(text).toContain(
		'release · project · loaded\n  Cut a release.',
	);
	expect(text).toContain('deploy · user · not offered to the model');
	expect(text).toContain('Warning · bad.md');
	chat.dispose();
});

test('/context lists the files in the prompt and says when project context is off', () => {
	expect(context_text(info, true)).toBe(
		'Context files in the prompt · 1\n/work/AGENTS.md · 120 bytes',
	);
	expect(context_text(info, false)).toContain(
		'Project context is off',
	);
	expect(context_text({ ...info, files: [] }, true)).toContain(
		'No context files',
	);
	expect(skills_text(undefined, [])).toContain('unavailable');
});

test('both commands read state only, so they run during a reply', () => {
	expect(command_of('/skills')?.changes).toBeFalsy();
	expect(command_of('/context')?.changes).toBeFalsy();
});

test('project context is on by default', () => {
	expect(new Settings().project_context).toBe('on');
});
