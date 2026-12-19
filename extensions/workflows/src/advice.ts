import type {
	ExtensionCheckedTool,
	ExtensionWorkflowAdvice,
	ExtensionWorkflowSources,
} from 'svarness';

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

	return [project, history];
}

export function workflow_advice(services: ExtensionWorkflowSources) {
	// An empty case_name or null means no case, as before.
	const parameters = {
		type: 'object',
		additionalProperties: false,
		properties: {
			case_name: {
				type: ['string', 'null'],
				pattern: `^$|${services.case_name_pattern}`,
				description:
					'Exact case ID from a prior result, not a skill or topic. Omit if unknown.',
			},
		},
	} as const;

	const tool: ExtensionCheckedTool<typeof parameters> = {
		name: 'workflow_advice',
		description:
			'Read measured project comparisons and separate workspace history. Start with no arguments to see the latest results and available case IDs. Prefer matching evals over general history. Never runs a benchmark.',
		parameters,
		checked: true,
		async run(args, signal) {
			signal.throwIfAborted();

			const text = await recommendation(
				services,
				typeof args.case_name === 'string' && args.case_name
					? args.case_name
					: undefined,
			);
			signal.throwIfAborted();

			return { text: text.join('\n\n') };
		},
	};

	return tool;
}
