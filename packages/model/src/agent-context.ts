import type { ToolCall } from '@earendil-works/pi-ai';
import type { AgentInfo, ReplyEvent } from '@svarness/domain';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { folder_skills, type AgentSkill } from './agent-skills.ts';
import { path_key } from './context-paths.ts';
import type { ExtensionsInfo } from './extensions-prompt.ts';
import { instruction_files } from './instruction-files.ts';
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
	// An empty skill list doesn't tell us whether project discovery is on.
	project?: boolean;
	files: { path: string; content: string }[];
	skills: AgentSkill[];
	warnings: string[];
	// To resolve the paths the model reads.
	cwd: string;
	home: string;
};

const project_skills = (cwd: string) =>
	resolve(cwd, '.agents', 'skills');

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
	const agent_dir = resolve(home, '.agents');
	const warnings: string[] = [];
	const files = instruction_files(agent_dir, cwd, home, project);
	const found = new Map<string, AgentSkill>();

	const add = (dir: string, source: 'user' | 'project') => {
		for (const skill of folder_skills(dir, source, warnings)) {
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

	if (project) add(project_skills(cwd), 'project');

	return {
		files,
		skills: [...found.values()],
		warnings,
		cwd,
		home,
		project,
	};
}

export function workflow_preference_hint(
	context: AgentContext,
): string {
	const { project, cwd, home } = context;

	if (project === undefined) return '';

	if (!project)
		return 'Project context is off. For project workflow preferences, tell the user to turn it on in F2. Do not save a personal skill instead.';

	if (path_key(cwd) === path_key(home))
		return 'No separate project skills folder here. Do not save project workflow preferences as personal skills.';

	const path = join(project_skills(cwd), '<name>', 'SKILL.md');

	return `For a project workflow preference ("always use this for …"), edit the matching project skill or create ${JSON.stringify(path)}, never a personal skill. Use YAML frontmatter with "name: <name>" and a narrow "description: Use when …". Give steps and checks or reference an existing skill. Edit the description to change the preference. To remove it, use "Use when explicitly requested by name."`;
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
			scope: s.sourceInfo.scope,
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

// Escape metadata, not the Markdown instructions inside the wrapper.
const prompt_xml = (text: string) =>
	text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');

export const file_block = ({
	path,
	content,
}: AgentContext['files'][number]) =>
	`<project_instructions${path ? ` path="${prompt_xml(path)}"` : ''}>\n${content}\n</project_instructions>`;

// The skill list as the model reads it; empty when it cannot read files.
export function skills_block(
	context: AgentContext,
	can_read: boolean,
) {
	if (!can_read) return '';
	const skills = skills_for_model(context);

	if (!skills.length) return '';

	const entries = skills.map(
		(skill) => `  <skill>
    <name>${prompt_xml(skill.name)}</name>
    <description>${prompt_xml(skill.description)}</description>
    <location>${prompt_xml(skill.filePath)}</location>
  </skill>`,
	);

	return `The following skills provide specialized instructions for specific tasks.
Use the read tool to load a skill's file when the task matches its description.
Resolve relative paths against the skill's directory (parent of SKILL.md). Use absolute paths in tool calls.

<available_skills>
${entries.join('\n')}
</available_skills>`;
}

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
