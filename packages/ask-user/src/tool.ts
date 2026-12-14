// The ask_user tool: the model offers a short list and waits for the answer.
import type {
	ExtraTool,
	ExtraToolResult,
	JsonObject,
} from '@svarness/domain';
import * as v from 'valibot';
import type { Answer, AskSpec, Questions } from './questions.ts';

export const ask_user_name = 'ask_user';

const max_options = 30;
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
	// An empty description is none.
	description: v.pipe(
		v.optional(line(max_description)),
		v.transform((text) => text || undefined),
	),
});

const args_schema = v.object({
	question: v.pipe(line(max_question), v.minLength(1)),
	options: v.pipe(
		v.array(option_schema),
		v.minLength(1),
		v.maxLength(max_options),
		v.check(
			(options) =>
				new Set(options.map((o) => o.label)).size === options.length,
			'Option labels must be different.',
		),
	),
	multi_select: v.optional(v.boolean(), false),
	free_text: v.optional(v.boolean(), true),
});

// The model's arguments as a question, or why they are not one.
export function parse_ask(
	args: JsonObject,
): { spec: AskSpec } | { problem: string } {
	const parsed = v.safeParse(args_schema, args);

	if (!parsed.success) return { problem: v.summarize(parsed.issues) };

	const { question, options, multi_select, free_text } =
		parsed.output;

	return {
		spec: { question, options, multiple: multi_select, free_text },
	};
}

const answered_text = (picked: readonly string[], text?: string) =>
	[
		picked.length ? `The user chose: ${picked.join('; ')}.` : '',
		text ? `The user typed: ${text}` : '',
	]
		.filter(Boolean)
		.join('\n');

// What the model is told, and the lines the reply shows the user.
export function ask_result(
	spec: AskSpec,
	answer: Answer,
): ExtraToolResult {
	if (answer.kind === 'stopped')
		return { text: 'The turn was stopped before the user answered.' };
	const asked = `> **Asked:** ${spec.question}`;

	if (answer.kind === 'dismissed')
		return {
			text: 'The user dismissed the question without answering. That is not a refusal or an approval. Carry on, and do not ask it again unless they ask.',
			shown: `${asked}\n> *Dismissed*`,
		};
	const text = answer.text?.replace(/\s+/gu, ' ').trim();

	return {
		text: answered_text(answer.picked, text),
		shown: `${asked}\n> **Answered:** ${[...answer.picked, text].filter(Boolean).join('; ')}`,
	};
}

export function ask_user_tool(questions: Questions): ExtraTool {
	return {
		name: ask_user_name,
		description:
			'Offer the user a short list to choose from and wait for the answer. Use it for a concrete choice you cannot make yourself, such as which of several files or packages to change. It is a convenience, not an approval step: the user can dismiss it, and then you carry on without an answer. Do not use it for exploratory conversation, to ask permission for work they already asked for, or to invent choices that narrow what they want. Give the complete list, and a short description for an option only when its label is not enough. Returns the labels the user chose and anything they typed instead.',
		parameters: {
			type: 'object',
			properties: {
				question: {
					type: 'string',
					description: 'The question to show.',
				},
				options: {
					type: 'array',
					description: `The choices, at most ${max_options}.`,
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
					description:
						'Let the user pick more than one. Default false.',
				},
				free_text: {
					type: 'boolean',
					description:
						'Let the user type an answer that is not listed. Default true.',
				},
			},
			required: ['question', 'options'],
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

			return ask_result(spec, await questions.ask(spec, signal));
		},
	};
}
