import { Conversation } from '@svarness/core';
import type { AgentInfo } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { command_of } from '../commands/commands.ts';
import { run_command } from '../commands/run.ts';
import type { AppServices } from '../services.ts';
import { Settings } from '../settings/settings.svelte.ts';
import {
	breakdown_text,
	context_text,
	skills_text,
} from './commands.ts';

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
	expect(text).toContain('simplify the skill release');
	expect(text).toContain(
		'release · project · loaded\n  Cut a release.',
	);
	expect(text).toContain('deploy · user · not offered to the model');
	expect(text).toContain('Warning · bad.md');
	chat.dispose();
});

const agent_only = { agent_info: () => info };

test('/context lists the files in the prompt and says when project context is off', () => {
	expect(context_text(agent_only, true)).toBe(
		'No request yet, so no sizes to show.\n\nContext files in the prompt · 1\n/work/AGENTS.md · 120 bytes',
	);
	expect(context_text(agent_only, false)).toContain(
		'Project context is off',
	);

	expect(
		context_text(
			{ agent_info: () => ({ ...info, files: [] }) },
			true,
		),
	).toContain('No context files');
	expect(skills_text(undefined, [])).toContain('unavailable');
	expect(context_text(undefined, true)).toContain('unavailable');
});

test('/context shows what fills the context, largest first, above the file list', () => {
	const text = context_text(
		{
			...agent_only,
			context_breakdown: () => ({
				used: 42_300,
				window: 200_000,
				estimated: 38_000,
				parts: [
					{ label: 'Your messages', tokens: 22_300 },
					{ label: 'Tool result · read', tokens: 20_000 },
				],
			}),
		},
		true,
	);

	expect(text).toStartWith('Context · 42k of 200k tokens · 21%\n');
	expect(text).toContain('scaled to the 42k input tokens');
	expect(text).toContain('(38k)');
	expect(text).toContain('██████░░░░░░    20k  Tool result · read');
	expect(text.indexOf('Your messages')).toBeLessThan(
		text.indexOf('Tool result'),
	);

	expect(text.indexOf('Tool result')).toBeLessThan(
		text.indexOf('Context files in the prompt'),
	);
});

test('/context bars compare each part with the request, not its largest part or the window', () => {
	const request = {
		used: 400,
		window: 4000,
		estimated: 800,
		parts: [
			{ label: 'Your messages', tokens: 300 },
			{ label: 'Replies', tokens: 100 },
		],
	};

	const text = breakdown_text(request);
	expect(text).toContain('█████████░░░    300  Your messages');
	expect(text).toContain('███░░░░░░░░░    100  Replies');
	expect(breakdown_text({ ...request, used: 0 })).not.toMatch(/[█░]/);
});

test('both commands read state only, so they run during a reply', () => {
	expect(command_of('/skills')?.changes).toBeFalsy();
	expect(command_of('/context')?.changes).toBeFalsy();
});

test('project context is on by default', () => {
	expect(new Settings().project_context).toBe('on');
});
