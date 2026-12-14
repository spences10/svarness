import type { Conversation } from '@svarness/core';
import {
	workflow_advice_name,
	type ExtraTool,
} from '@svarness/domain';
import { case_name_pattern } from '@svarness/eval-case';
import * as v from 'valibot';
import type { AdviceServices, AppServices } from '../services.ts';
import { eval_command, eval_guide } from './eval-command.ts';

// A missing or unreadable source must not hide the other one or the guide.
async function advice_text(
	label: string,
	read: () => string | Promise<string> | undefined,
) {
	try {
		return (await read()) ?? `${label} unavailable.`;
	} catch (error) {
		const why =
			error instanceof Error ? error.message : String(error);

		return `${label} unavailable: ${why}`;
	}
}

const project_text = (services?: AdviceServices, name?: string) =>
	advice_text('Project evals', () => services?.eval_advice?.(name));

async function recommendation(
	services?: AdviceServices,
	name?: string,
) {
	const project = await project_text(services, name);

	const history = await advice_text('Workspace history', () =>
		services?.model_history?.(),
	);

	return `${project}\n\n${history}`;
}

export async function eval_request(
	args: string,
	chat: Conversation,
	services?: AppServices,
) {
	const match = /^recommend(?:\s+(\S+))?$/.exec(args);

	if (args && !match) return eval_command(args, chat, services);

	if (match?.[1] && !case_name_pattern.test(match[1]))
		return { kind: 'message' as const, text: eval_guide };

	const text = match
		? await recommendation(services, match[1])
		: `${await project_text(services)}\n\n${eval_guide}\nAsk “Which model should I try for this project?”`;

	return { kind: 'message' as const, text };
}

const advice_schema = v.strictObject({
	case_name: v.nullish(
		v.union([
			v.literal(''),
			v.pipe(v.string(), v.regex(case_name_pattern)),
		]),
	),
});

export function workflow_tool(services: AdviceServices): ExtraTool {
	return {
		name: workflow_advice_name,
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

			return {
				text: await recommendation(
					services,
					parsed.output.case_name || undefined,
				),
			};
		},
	};
}
