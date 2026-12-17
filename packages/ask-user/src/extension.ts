import type { ExtensionContext } from '@svarness/domain/extension-api';
import { form_helpers, to_spec } from './form.ts';
import { distinct_labels, type Questions } from './questions.ts';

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
