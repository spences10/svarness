import type {
	ExtensionForm,
	ExtensionJson,
} from '@svarness/domain/extension-api';
import * as v from 'valibot';
import {
	distinct_labels,
	type AskSpec,
	type SelectionAnswer,
} from './questions.ts';

const max_options = 30;
const max_questions = 8;
const max_question = 500;
const max_label = 200;
const max_description = 500;

const form_line = (max: number) =>
	v.pipe(
		v.string(),
		v.transform((text) => text.replace(/\s+/gu, ' ').trim()),
		v.maxLength(max),
	);

const option_schema = v.object({
	label: v.pipe(form_line(max_label), v.minLength(1)),
	description: v.pipe(
		v.optional(form_line(max_description)),
		v.transform((text) => text || undefined),
	),
});

const question_schema = v.strictObject({
	title: v.optional(form_line(max_label)),
	question: v.pipe(form_line(max_question), v.minLength(1)),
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

const form_question = v.pipe(
	v.partial(question_schema, ['options']),
	v.check(
		({ options, multi_select, free_text }) =>
			!!options || (free_text && !multi_select),
		'Provide options for a choice or allow a typed answer.',
	),
);

export const to_spec = ({
	multi_select,
	options = [],
	...item
}: v.InferOutput<typeof form_question>): AskSpec => ({
	...item,
	options,
	multiple: multi_select,
});

const form_schema = v.pipe(
	v.array(form_question),
	v.minLength(1),
	v.maxLength(max_questions),
);

function format_selection(answer: SelectionAnswer) {
	const text = answer.text?.replace(/\s+/gu, ' ').trim();
	const label = [...answer.picked, text].filter(Boolean).join('; ');

	return { text, label };
}

export const answer_label = (answer: SelectionAnswer) =>
	format_selection(answer).label;

export const form_helpers = {
	max_options,
	max_questions,
	parse(input: ExtensionJson) {
		const parsed = v.safeParse(form_schema, input);

		return parsed.success
			? { questions: parsed.output }
			: { problem: v.summarize(parsed.issues) };
	},
	selection: format_selection,
} satisfies ExtensionForm;
