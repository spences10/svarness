import type {
	ExtensionTool,
	ExtensionWorkflowAdvice,
	ExtensionWorkflowSources,
} from 'svarness';
import * as v from 'valibot';

const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

async function advice_text(
	label: string,
	read: () => string | Promise<string> | undefined,
) {
	try {
		return (await read()) ?? `${label} unavailable.`;
	} catch (error) {
		const why = error_text(error);

		return `${label} unavailable: ${why}`;
	}
}

export const project_text = (
	services: ExtensionWorkflowAdvice,
	name?: string,
) => advice_text('Project evals', () => services.eval_advice?.(name));

export async function recommendation(
	services: ExtensionWorkflowAdvice,
	name?: string,
) {
	const project = await project_text(services, name);

	const history = await advice_text('Workspace history', () =>
		services.model_history?.(),
	);

	return `${project}\n\n${history}`;
}

export function workflow_advice(
	services: ExtensionWorkflowSources,
): ExtensionTool {
	const case_name_pattern = new RegExp(services.case_name_pattern);

	const advice_schema = v.strictObject({
		case_name: v.nullish(
			v.union([
				v.literal(''),
				v.pipe(v.string(), v.regex(case_name_pattern)),
			]),
		),
	});

	return {
		name: 'workflow_advice',
		description:
			'Read measured project comparisons and separate workspace history. Start with no arguments to see the latest results and available case IDs. Prefer matching evals over general history. Never runs a benchmark.',
		parameters: {
			type: 'object',
			additionalProperties: false,
			properties: {
				case_name: {
					type: 'string',
					pattern: case_name_pattern.source,
					description:
						'Exact case ID from a prior result, not a skill or topic. Omit if unknown.',
				},
			},
		},
		async run(args, signal) {
			signal.throwIfAborted();
			const parsed = v.safeParse(advice_schema, args);

			if (!parsed.success)
				return {
					is_error: true,
					text: 'Expected only an optional case_name.',
				};

			const text = await recommendation(
				services,
				parsed.output.case_name || undefined,
			);
			signal.throwIfAborted();

			return { text };
		},
	};
}
