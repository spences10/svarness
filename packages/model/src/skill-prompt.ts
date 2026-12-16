import type { AgentInfo } from '@svarness/domain';
import { dirname } from 'node:path';
import { prompt_xml } from './agent-context.ts';
import { skill_body } from './agent-skills.ts';

// Only an explicit user command can select a hidden skill. Never resolve
// the typed name as a path, or expand old commands during model replay.
export function skill_prompt(
	info: AgentInfo,
	name: string,
	args: string,
) {
	const skill = info.skills.find((entry) => entry.name === name);

	if (!skill)
		throw new Error(
			`Unknown skill "${name}". Type /skills to browse.`,
		);
	const body = skill_body(skill.path);

	if (!body) throw new Error(`Skill "${name}" has no instructions.`);

	const block = `<skill name="${prompt_xml(name)}" location="${prompt_xml(skill.path)}">
References are relative to ${dirname(skill.path)}.

${body}
</skill>`;

	return { name, prompt: args ? `${block}\n\n${args}` : block };
}
