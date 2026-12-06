// Project instructions and skills, loaded the way Pi loads them: pi's own
// loaders and prompt formatter, pointed at the `.agents` folders.
import {
	formatSkillsForPrompt,
	loadProjectContextFiles,
	loadSkillsFromDir,
	stripFrontmatter,
	type Skill,
} from '@earendil-works/pi-coding-agent';
import type { AgentInfo } from '@svarness/core';
import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, isAbsolute } from 'node:path';
import { tool_result } from './workspace-tools';

export const skill_tool_name = 'load_skill';

const skill_limit = 65_536;

export type AgentContext = {
	files: { path: string; content: string }[];
	skills: Skill[];
	warnings: string[];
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

	return { files, skills: [...found.values()], warnings };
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
) {
	const context = () =>
		load_agent_context({ cwd, home, project: project() });

	return { context, info: () => agent_info(context()) };
}

export const skills_for_model = (context: AgentContext) =>
	context.skills.filter((s) => !s.disableModelInvocation);

// Pi's wording: project files wrapped in <project_instructions>, then the
// <available_skills> list from pi's formatter. Pi tells the model to read the
// SKILL.md path; svarness skills can live outside the workspace, where the
// read tool does not go, so the model calls load_skill with the name instead.
export function agent_prompt(context: AgentContext) {
	const parts: string[] = [];

	if (context.files.length)
		parts.push(
			[
				'Project-specific instructions and guidelines:',
				...context.files.map(
					({ path, content }) =>
						`<project_instructions path="${path}">\n${content}\n</project_instructions>`,
				),
			].join('\n\n'),
		);

	const skills = formatSkillsForPrompt(
		skills_for_model(context),
		'indirect',
	).trim();

	if (skills)
		parts.push(
			skills +
				`\nCall ${skill_tool_name} with a skill's name to read its full instructions.`,
		);

	return parts.join('\n\n');
}

export const skill_tools: Tool[] = [
	{
		name: skill_tool_name,
		description:
			"Load a skill's full instructions by name, from the available skills in the system prompt. Call it when the task matches the skill's description.",
		parameters: {
			type: 'object',
			properties: {
				name: {
					type: 'string',
					description: 'The skill name from <available_skills>.',
				},
			},
			required: ['name'],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

// The block Pi's /skill:name command expands to.
export function skill_block(skill: Skill) {
	const body = stripFrontmatter(
		readFileSync(skill.filePath, 'utf8'),
	).trim();

	const text = `<skill name="${skill.name}" location="${skill.filePath}">\nReferences are relative to ${skill.baseDir}.\n\n${body}\n</skill>`;

	return text.length > skill_limit
		? text.slice(0, skill_limit) + '\n[truncated]'
		: text;
}

export function run_skill(
	call: ToolCall,
	context: AgentContext,
	on_tool: (name: string) => void,
	on_skill: (name: string) => void,
) {
	if (
		call.argumentsError !== undefined ||
		Object.keys(call.arguments ?? {}).join() !== 'name'
	)
		return tool_result(
			call,
			'Invalid load_skill arguments: expected { name: string }.',
			true,
		);
	on_tool(call.name);
	const skills = skills_for_model(context);
	const skill = skills.find((s) => s.name === call.arguments.name);

	if (!skill)
		return tool_result(
			call,
			`No skill ${JSON.stringify(call.arguments.name).slice(0, 64)}. Skills: ${skills.map((s) => s.name).join(', ') || 'none'}.`,
			true,
		);

	try {
		const text = skill_block(skill);

		on_skill(skill.name);

		return tool_result(call, text, false);
	} catch {
		return tool_result(
			call,
			`Could not read the skill ${skill.name}.`,
			true,
		);
	}
}
