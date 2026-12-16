import { agent_info, load_agent_context } from '@svarness/model';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import type { EvalCase } from './cases.ts';
import type { Results } from './results.ts';

export async function read_eval_skill(cwd: string, name: string) {
	const { skills } = agent_info(
		load_agent_context({ cwd, home: homedir(), project: true }),
	);

	const selected = skills.find((s) => s.name === name && !s.hidden);

	if (!selected)
		throw new Error(
			`No visible skill named "${name}". Check /skills.`,
		);

	const text = await readFile(selected.path, 'utf8');
	const sha256 = createHash('sha256').update(text).digest('hex');

	return {
		skill: { name, sha256 },
		apply: (task: string) =>
			`Use this skill for the task below:\n\n${text}\n\nTask:\n${task}`,
	};
}

export async function with_eval_skill(
	cases: EvalCase[],
	cwd: string,
	name: string | undefined,
) {
	if (name === undefined) return { cases, skill: undefined };
	const { skill, apply } = await read_eval_skill(cwd, name);

	return {
		skill,
		cases: cases.map((item) => ({
			...item,
			prompt: apply(item.prompt),
		})),
	};
}

export function skill_trials(results: Results) {
	return results.runs
		.map((run) =>
			JSON.stringify([
				run.model,
				run.case,
				run.attempt,
				run.checks.map((check) => check.name).sort(),
			]),
		)
		.sort()
		.join('\n');
}

export const skill_label = (skill: Results['skill']) =>
	skill ? `${skill.name} (${skill.sha256.slice(0, 12)})` : 'no skill';
