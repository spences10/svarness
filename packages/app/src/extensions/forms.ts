import type {
	ExtensionContext,
	ExtensionForm,
	ExtensionJson,
} from '@svarness/domain/extension-api';
import * as v from 'valibot';
import {
	distinct_labels,
	format_selection,
	type AskSpec,
	type Questions,
} from '../questions.ts';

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

const to_spec = ({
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

export function extension_ui(
	questions: Questions | undefined,
	signal: AbortSignal,
	notify: (text: string) => void,
): Pick<
	ExtensionContext['ui'],
	'form' | 'select' | 'input' | 'confirm' | 'secret' | 'notify'
> {
	const yes = 'Yes';

	async function ask(
		question: string,
		options?: readonly string[],
		masked = false,
	) {
		if (!questions || signal.aborted) return undefined;

		if (
			options &&
			(!options.length ||
				options.some((label) => !label.trim()) ||
				!distinct_labels(options))
		)
			throw new Error('Provide distinct, non-empty options.');

		const answer = await questions.ask_in_turn(
			{
				question,
				options: (options ?? []).map((label) => ({ label })),
				multiple: false,
				free_text: options === undefined,
				masked,
			},
			signal,
		);

		return answer.kind === 'answered'
			? (answer.picked[0] ?? answer.text)
			: undefined;
	}

	return {
		confirm: async (text, detail) =>
			(await ask(detail ? `${text}\n\n${detail}` : text, [
				yes,
				'No',
			])) === yes,
		select: (text, options) => ask(text, options),
		input: (text) => ask(text),
		secret: (text) => ask(text, undefined, true),
		async form(items, options) {
			if (!questions || signal.aborted) return undefined;
			const parsed = form_helpers.parse(items);

			if ('problem' in parsed)
				throw new Error(`Invalid form: ${parsed.problem}`);
			const specs = parsed.questions.map(to_spec);

			const answer = await (options?.queue === false
				? questions.ask(specs, signal)
				: questions.ask_in_turn(specs, signal));

			if (answer.kind === 'submitted') return answer.answers;

			if (answer.kind === 'answered') {
				const { picked, text } = answer;

				return [{ picked, text }];
			}

			return undefined;
		},
		notify(text) {
			if (!signal.aborted) notify(text);
		},
	};
}
