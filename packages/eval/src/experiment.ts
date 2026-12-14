import { thinking_values } from '@svarness/domain';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import * as v from 'valibot';
import { adopt_strategy } from './adopt.ts';
import type { EvalCase } from './cases.ts';
import type { live_sources } from './live.ts';
import { observed_pick, type ModelSummary } from './results.ts';
import type { ModelSource } from './run.ts';
import { read_eval_skill } from './skill.ts';
import {
	read_strategy,
	strategy_variants,
	type Strategy,
} from './strategy.ts';

export type ExperimentOptions = {
	model?: string[];
	strategy?: string[];
	optimize?: boolean;
	cheaper?: string;
	thinking?: string;
	skill?: string;
};

const trial_hash = (serialized: string) =>
	createHash('sha256').update(serialized).digest('hex');

// Keep task text and check arguments out of results. A change to the
// instructions, checks or starting commit is not a like-for-like trial.
export function suite_hash(cases: readonly EvalCase[]) {
	return trial_hash(
		JSON.stringify(
			cases.map(({ name, prompt, setup, checks, start }) => ({
				name,
				prompt,
				setup,
				checks,
				commit: start.kind === 'base' ? start.commit : undefined,
			})),
		),
	);
}

export async function experiment_plan(
	start: string,
	workspace: string,
	values: ExperimentOptions,
) {
	const models = values.model ?? [];
	const strategies: Strategy[] = [];

	const skills = new Map<
		string,
		Awaited<ReturnType<typeof read_eval_skill>>
	>();

	for (const file of values.strategy ?? []) {
		const strategy = await read_strategy(resolve(start, file));
		strategies.push(strategy);

		if (values.optimize)
			strategies.push(...strategy_variants(strategy, values.cheaper));

		if (strategy.skill && !skills.has(strategy.skill))
			skills.set(
				strategy.skill,
				await read_eval_skill(workspace, strategy.skill),
			);
	}

	const labels = [...models, ...strategies.map((s) => s.name)];

	if (new Set(labels).size !== labels.length)
		throw new Error('Give each model and strategy a different name.');

	const fingerprints = strategies.map((s) => ({
		name: s.name,
		sha256: trial_hash(
			JSON.stringify([
				s,
				s.skill && skills.get(s.skill)?.skill.sha256,
			]),
		),
		...(s.skill && { skill: skills.get(s.skill)?.skill }),
	}));

	return {
		models,
		strategies,
		skills,
		labels,
		fingerprints,
		thinking: values.thinking,
	};
}

type TrialPlan = Awaited<ReturnType<typeof experiment_plan>>;

export async function save_choice(
	workspace: string,
	name: string,
	plan: TrialPlan,
	summaries: ModelSummary[],
	skill?: string,
) {
	const { choice } = observed_pick(summaries);

	if (!choice) return console.log('No clear winner. No skill saved.');

	const selected: Strategy = plan.strategies.find(
		(s) => s.name === choice.model,
	) ?? {
		name,
		skill,
		steps: [{ role: 'implement', model: choice.model }],
	};

	const thinking = v.parse(
		v.picklist(thinking_values),
		plan.thinking ?? 'off',
	);

	const steps = selected.steps.map((step) => ({
		...step,
		thinking: step.thinking ?? thinking,
	}));

	const path = await adopt_strategy(
		workspace,
		{ ...selected, steps },
		name,
	);

	console.log(
		`Saved ${choice.model} as ${path}. Ask to use ${name}.`,
	);
}

export function preview_plan(plan: TrialPlan, trials: number) {
	const roles = plan.strategies.reduce(
		(sum, s) => sum + s.steps.length,
		plan.models.length,
	);

	const attempts = trials * plan.labels.length;
	const turns = roles * trials;

	return [
		`${attempts} attempt${attempts === 1 ? '' : 's'} · at most ${turns} agent turn${turns === 1 ? '' : 's'} (each can make multiple requests)`,
		...plan.models,
		...plan.strategies.map(
			(s) =>
				`${s.name}${s.skill ? ` [${s.skill}]` : ''}: ${s.steps.map((step) => `${step.role} ${step.model}`).join(' → ')}`,
		),
	].join('\n');
}

// Resolve every model before the first request. Reuse a factory, not a
// conversation, when only the agent's role changes.
export async function experiment_sources(
	plan: TrialPlan,
	load: typeof live_sources,
) {
	const sources: ModelSource[] = plan.models.length
		? await load(plan.models, plan.thinking)
		: [];

	const known = new Map(
		sources.map((source) => [
			JSON.stringify([source.name, plan.thinking]),
			source,
		]),
	);

	for (const strategy of plan.strategies) {
		const steps: NonNullable<ModelSource['strategy']> = [];

		for (const step of strategy.steps) {
			const thinking = step.thinking ?? plan.thinking;
			const key = JSON.stringify([step.model, thinking]);

			const source =
				known.get(key) ?? (await load([step.model], thinking))[0];

			if (!source)
				throw new Error(`Could not resolve ${step.model}.`);
			known.set(key, source);
			const skill = step.role === 'implement' && strategy.skill;
			steps.push({
				...step,
				source,
				...(skill && { apply_skill: plan.skills.get(skill)?.apply }),
			});
		}

		sources.push({
			name: strategy.name,
			strategy: steps,
			create: (tools) => steps[0].source.create(tools),
		});
	}

	return sources;
}
