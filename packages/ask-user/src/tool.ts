// The model can ask one question or group independent choices in one form.
import type {
	ExtraTool,
	ExtraToolResult,
	JsonObject,
} from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionQuestion,
} from '@svarness/domain/extension-api';
import * as v from 'valibot';
import {
	distinct_labels,
	type Answer,
	type AskSpec,
	type SelectionAnswer,
} from './questions.ts';

export const ask_user_name = 'ask_user';

const max_options = 30;
const max_questions = 8;
const max_question = 500;
const max_label = 200;
const max_description = 500;

// Text as one line, so it sits in a quote and a list.
const line = (max: number) =>
	v.pipe(
		v.string(),
		v.transform((text) => text.replace(/\s+/gu, ' ').trim()),
		v.maxLength(max),
	);

const option_schema = v.object({
	label: v.pipe(line(max_label), v.minLength(1)),
	description: v.pipe(
		v.optional(line(max_description)),
		v.transform((text) => text || undefined),
	),
});

const question_schema = v.strictObject({
	title: v.optional(line(max_label)),
	question: v.pipe(line(max_question), v.minLength(1)),
	options: v.pipe(
		v.array(option_schema),
		v.minLength(1),
		v.maxLength(max_options),
		v.check(
			(options) => distinct_labels(options.map((o) => o.label)),
			'Option labels must be different.',
		),
	),
	multi_select: v.optional(v.boolean(), false),
	free_text: v.optional(v.boolean(), true),
});

// Only extension forms may omit options for a text field.
const form_question = v.pipe(
	v.partial(question_schema, ['options']),
	v.check(
		({ options, multi_select, free_text }) =>
			!!options || (free_text && !multi_select),
		'Provide options for a choice or allow a typed answer.',
	),
);

const to_spec = ({
	multi_select,
	options = [],
	...item
}: v.InferOutput<typeof form_question>): AskSpec => ({
	...item,
	options,
	multiple: multi_select,
});

export const form_schema = v.pipe(
	v.array(form_question),
	v.minLength(1),
	v.maxLength(max_questions),
	v.transform((items) => items.map(to_spec)),
);

const group_schema = v.strictObject({
	questions: v.pipe(
		v.array(question_schema),
		v.minLength(2),
		v.maxLength(max_questions),
	),
});

export function parse_ask(
	args: JsonObject,
): { spec: ExtensionQuestion[] } | { problem: string } {
	const parsed = v.safeParse(
		'questions' in args ? group_schema : question_schema,
		args,
	);

	if (!parsed.success) return { problem: v.summarize(parsed.issues) };
	const { output } = parsed;

	return {
		spec: 'questions' in output ? output.questions : [output],
	};
}

const typed_words = (answer: SelectionAnswer) =>
	answer.text?.replace(/\s+/gu, ' ').trim();

export const answer_label = (answer: SelectionAnswer) =>
	[...answer.picked, typed_words(answer)].filter(Boolean).join('; ');

// A single question keeps its original result. A group is returned in
// question order, even when the user answered the tabs in a different order.
export function ask_result(
	items: readonly ExtensionQuestion[],
	answer: Answer,
): ExtraToolResult {
	if (answer.kind === 'stopped')
		return { text: 'The turn was stopped before the user answered.' };

	if (answer.kind === 'submitted') {
		const results = items.map(({ question }, i) => {
			const selection = answer.answers[i];

			return {
				question,
				picked: selection.picked,
				text: typed_words(selection),
			};
		});

		return {
			text: JSON.stringify(results),
			shown: results
				.map((item) => `> **${item.question}** ${answer_label(item)}`)
				.join('\n'),
		};
	}

	const asked = items
		.map(({ question }) => `> **Asked:** ${question}`)
		.join('\n');

	if (answer.kind === 'dismissed')
		return {
			text:
				items.length === 1
					? 'The user dismissed the question without answering. That is not a refusal or an approval. Carry on, and do not ask it again unless they ask.'
					: 'The user dismissed the whole form. No answers were submitted. Carry on without asking again.',
			shown: `${asked}\n> *Dismissed*`,
		};
	const text = typed_words(answer);

	return {
		text: [
			answer.picked.length
				? `The user chose: ${answer.picked.join('; ')}.`
				: '',
			text ? `The user typed: ${text}` : '',
		]
			.filter(Boolean)
			.join('\n'),
		shown: `${asked}\n> **Answered:** ${answer_label(answer)}`,
	};
}

const question_fields = {
	question: { type: 'string', description: 'The question to show.' },
	options: {
		type: 'array',
		minItems: 1,
		maxItems: max_options,
		items: {
			type: 'object',
			properties: {
				label: { type: 'string' },
				description: { type: 'string' },
			},
			required: ['label'],
			additionalProperties: false,
		},
	},
	multi_select: {
		type: 'boolean',
		description: 'Allow several choices. Default false.',
	},
	free_text: {
		type: 'boolean',
		description: 'Allow a typed answer. Default true.',
	},
};

export function ask_registration(enabled: () => boolean) {
	return (api: ExtensionApi) => {
		const tool = ask_user_tool((signal) => api.ui(signal));
		api.register_tool_source([ask_user_name], () =>
			enabled() ? [tool] : [],
		);
	};
}

export function ask_user_tool(
	ui: (signal: AbortSignal) => Pick<ExtensionContext['ui'], 'form'>,
): ExtraTool {
	return {
		name: ask_user_name,
		description: `Offer a short list for a concrete choice only the user can make. Send question and options for one choice, or questions alone for 2 to ${max_questions} independent questions reviewed and submitted together. Ask dependent questions separately. Give the complete list; add descriptions only when labels are unclear. Do not ask for approval of requested work, invent choices or use this for exploratory conversation. On dismissal carry on without an answer.`,
		parameters: {
			type: 'object',
			properties: {
				...question_fields,
				questions: {
					type: 'array',
					minItems: 2,
					maxItems: max_questions,
					items: {
						type: 'object',
						properties: {
							...question_fields,
							title: {
								type: 'string',
								description: 'Short tab label, e.g. Database.',
							},
						},
						required: ['question', 'options'],
						additionalProperties: false,
					},
				},
			},
			additionalProperties: false,
		},
		async run(args, signal) {
			const parsed = parse_ask(args);

			if ('problem' in parsed)
				return {
					text: `Invalid ask_user arguments: ${parsed.problem}`,
					is_error: true,
				};
			const { spec } = parsed;

			const answers = signal.aborted
				? undefined
				: await ui(signal).form(spec, { queue: false });

			if (!answers)
				return ask_result(spec, {
					kind: signal.aborted ? 'stopped' : 'dismissed',
				});

			return ask_result(
				spec,
				spec.length === 1
					? { kind: 'answered', ...answers[0] }
					: { kind: 'submitted', answers },
			);
		},
	};
}
