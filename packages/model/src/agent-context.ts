// Project instructions and skills, loaded the way Pi loads them: pi's own
// loaders and prompt formatter, pointed at the `.agents` folders.
import type { ToolCall } from '@earendil-works/pi-ai';
import {
	formatSkillsForPrompt,
	loadProjectContextFiles,
	loadSkillsFromDir,
	type Skill,
} from '@earendil-works/pi-coding-agent';
import type { AgentInfo, ReplyEvent } from '@svarness/core';
import { homedir } from 'node:os';
import {
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
} from 'node:path';
import type { ExtensionsInfo } from './extensions-prompt.ts';
import { role_path } from './role-file.ts';
import { workspace_input } from './tools/workspace.ts';

export type AgentContext = {
	role_file?: string;
	// The role's text when it was read for the model already, and whether
	// its file is on the user's machine, out of the agent's reach.
	role?: string;
	role_remote?: boolean;
	// The user's own extensions, when the app has them (docs/extensions.md).
	extensions?: ExtensionsInfo;
	files: { path: string; content: string }[];
	skills: Skill[];
	warnings: string[];
	// To resolve the paths the model reads.
	cwd: string;
	home: string;
};

const inside = (parent: string, path: string) => {
	const rel = relative(parent, path);

	return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

// Read only the documented places: `~/.agents/{AGENTS.md,CLAUDE.md,skills}` for
// the user, and for the project the AGENTS.md or CLAUDE.md of the workspace
// and each parent up to home, plus `<workspace>/.agents/skills`. A project
// skill replaces a user skill of the same name.
export function load_agent_context(options: {
	cwd: string;
	home: string;
	// False: the user's files only.
	project: boolean;
}): AgentContext {
	const { cwd, home, project } = options;
	const agent_dir = join(home, '.agents');
	const warnings: string[] = [];

	const files = loadProjectContextFiles({
		cwd,
		agentDir: agent_dir,
	}).filter((file) => {
		const dir = dirname(file.path);

		if (dir === agent_dir) return true;

		// Parents above home are not the user's project.
		return project && (!inside(home, cwd) || inside(home, dir));
	});

	const found = new Map<string, Skill>();

	const add = (dir: string, source: 'user' | 'project') => {
		const result = loadSkillsFromDir({ dir, source });

		for (const d of result.diagnostics)
			warnings.push(`${d.path ?? dir}: ${d.message}`);

		for (const skill of result.skills) {
			const earlier = found.get(skill.name);

			if (earlier && source === 'user') continue;

			if (earlier)
				warnings.push(
					`${skill.filePath}: replaces the user skill ${skill.name} (${earlier.filePath})`,
				);
			found.set(skill.name, skill);
		}
	};

	add(join(agent_dir, 'skills'), 'user');

	if (project) add(join(cwd, '.agents', 'skills'), 'project');

	return { files, skills: [...found.values()], warnings, cwd, home };
}

// For /context and /skills: where things came from, never their text.
export function agent_info(context: AgentContext): AgentInfo {
	return {
		files: context.files.map((f) => ({
			path: f.path,
			bytes: Buffer.byteLength(f.content),
		})),
		skills: context.skills.map((s) => ({
			name: s.name,
			description: s.description,
			path: s.filePath,
			scope: s.sourceInfo.scope === 'user' ? 'user' : 'project',
			hidden: s.disableModelInvocation,
		})),
		warnings: context.warnings,
	};
}

// What the app reads from: the model gets `context`, /skills and /context `info`.
export function create_agent_source(
	cwd: string,
	project: () => boolean,
	home = homedir(),
	// Read at each reply: the folders extensions load from and what loaded.
	extensions?: () => ExtensionsInfo | undefined,
) {
	const context = () => ({
		...load_agent_context({ cwd, home, project: project() }),
		role_file: role_path(),
		extensions: extensions?.(),
	});

	return { context, info: () => agent_info(context()) };
}

export const skills_for_model = (context: AgentContext) =>
	context.skills.filter((s) => !s.disableModelInvocation);

// Pi's wording, from pi's own formatter: project files wrapped in
// <project_instructions>, then <available_skills>. The model loads a skill by
// reading the SKILL.md path listed there with its read tool, as in Pi, which
// lists skills only when it has a read tool.
export const file_block = ({
	path,
	content,
}: AgentContext['files'][number]) =>
	`<project_instructions${path ? ` path="${path}"` : ''}>\n${content}\n</project_instructions>`;

// The skill list as the model reads it; empty when it cannot read files.
export const skills_block = (
	context: AgentContext,
	can_read: boolean,
) =>
	can_read
		? formatSkillsForPrompt(skills_for_model(context), 'read').trim()
		: '';

export function agent_prompt(
	context: AgentContext,
	can_read: boolean,
) {
	const parts: string[] = [];

	if (context.files.length)
		parts.push(
			[
				'Project-specific instructions and guidelines:',
				...context.files.map(file_block),
			].join('\n\n'),
		);

	const skills = skills_block(context, can_read);

	if (skills) parts.push(skills);

	return parts.join('\n\n');
}

// A successful skill load gets a skill receipt instead of a second read row.
export function read_receipt(
	call: ToolCall,
	failed: boolean,
	context?: AgentContext,
): ReplyEvent | undefined {
	if (call.name !== 'read') return;
	const path = workspace_input(call, 'path');

	if (!path) return;

	if (!failed && context) {
		const full = path.startsWith('~/')
			? join(context.home, path.slice(2))
			: resolve(context.cwd, path);

		const skill = skills_for_model(context).find(
			(s) => s.filePath === full,
		);

		if (skill) return { type: 'skill', name: skill.name };
	}

	return { type: 'read', path, failed };
}
