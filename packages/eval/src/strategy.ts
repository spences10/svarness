import { thinking_values } from '@svarness/domain';
import { env_selection } from '@svarness/model';
import { readFile } from 'node:fs/promises';
import * as v from 'valibot';

export const role_schema = v.picklist([
	'plan',
	'implement',
	'review',
	'rescue',
]);

const slug = v.pipe(
	v.string(),
	v.regex(
		/^[a-z0-9]+(?:-[a-z0-9]+)*$/,
		'Use lowercase letters and digits separated by hyphens.',
	),
);

const model_schema = v.pipe(
	v.string(),
	v.check(
		(value) => value === value.trim() && !!env_selection(value),
		'Expected provider/model.',
	),
);

const step_schema = v.pipe(
	v.strictObject({
		role: role_schema,
		model: model_schema,
		thinking: v.optional(v.picklist(thinking_values)),
		instructions: v.optional(
			v.pipe(
				v.string(),
				v.regex(/\S/, 'Instructions cannot be blank.'),
			),
		),
		tools: v.optional(v.picklist(['edit', 'full'])),
	}),
	v.check(
		(step) => step.role !== 'plan' || step.tools === undefined,
		'Plan is read-only. Omit tools.',
	),
);

export const strategy_schema = v.strictObject({
	name: slug,
	skill: v.optional(slug),
	steps: v.pipe(
		v.array(step_schema),
		v.check(
			(steps) => steps.some((step) => step.role === 'implement'),
			'An implement step is required.',
		),
		v.check(
			(steps) => {
				const ranks = steps.map(({ role }) =>
					role_schema.options.indexOf(role),
				);

				return ranks.every(
					(rank, i) => i === 0 || rank > ranks[i - 1],
				);
			},
			`Use each role at most once, in order: ${role_schema.options.join(', ')}.`,
		),
	),
});

export type Strategy = v.InferOutput<typeof strategy_schema>;

export async function read_strategy(path: string): Promise<Strategy> {
	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), strategy_schema),
		await readFile(path, 'utf8'),
	);

	if (!parsed.success)
		throw new Error(`${path}: ${v.summarize(parsed.issues)}`);

	return parsed.output;
}

/** Each variant starts from the original, never from another variant. */
export function strategy_variants(
	strategy: Strategy,
	cheaper?: string,
): Strategy[] {
	if (cheaper !== undefined) v.parse(model_schema, cheaper);

	const variants: Strategy[] = [];

	function variant(suffix: string) {
		const copy = structuredClone(strategy);
		copy.name += `-${suffix}`;
		variants.push(copy);

		return copy;
	}

	for (const [i, { role }] of strategy.steps.entries()) {
		if (role !== 'implement')
			variant(`no-${role}`).steps.splice(i, 1);
	}

	if (strategy.skill) delete variant('no-skill').skill;

	for (const [i, step] of strategy.steps.entries()) {
		const { role } = step;

		if (step.instructions)
			delete variant(`no-${role}-instructions`).steps[i].instructions;

		if (role !== 'plan' && step.tools !== 'edit')
			variant(`no-${role}-shell`).steps[i].tools = 'edit';

		if (cheaper && step.model !== cheaper)
			variant(`cheaper-${role}`).steps[i].model = cheaper;
	}

	return variants;
}
