import type {
	ExtensionQuestion,
	ExtensionSelection,
} from '@svarness/domain/extension-api';

export type AskOption = NonNullable<
	ExtensionQuestion['options']
>[number];

export type AskSpec = {
	title?: string;
	question: string;
	options: AskOption[];
	multiple: boolean;
	free_text: boolean;
	masked?: boolean;
};

export type Ask = { id: number; items: readonly AskSpec[] };

export type SelectionAnswer = ExtensionSelection;

export function format_selection(answer: SelectionAnswer) {
	const text = answer.text?.replace(/\s+/gu, ' ').trim();
	const label = [...answer.picked, text].filter(Boolean).join('; ');

	return { text, label };
}

export type Answer =
	| ({ kind: 'answered' } & SelectionAnswer)
	| { kind: 'submitted'; answers: readonly SelectionAnswer[] }
	| { kind: 'dismissed' }
	| { kind: 'stopped' };

export const max_text = 2000;

export const distinct_labels = (labels: readonly string[]) =>
	new Set(labels).size === labels.length;

export function answer_fits(
	ask: AskSpec,
	answer: SelectionAnswer,
): boolean {
	const { picked, text } = answer;

	if (
		!picked.every((label) =>
			ask.options.some((o) => o.label === label),
		) ||
		!distinct_labels(picked) ||
		(!ask.multiple && picked.length > 1)
	)
		return false;

	if (
		text !== undefined &&
		(!ask.free_text || text.length > max_text)
	)
		return false;

	return picked.length > 0 || !!text?.trim();
}

function submission_fits({ items }: Ask, answer: Answer) {
	if (answer.kind === 'dismissed') return true;

	if (answer.kind === 'answered')
		return items.length === 1 && answer_fits(items[0], answer);

	return (
		answer.kind === 'submitted' &&
		items.length > 1 &&
		answer.answers.length === items.length &&
		items.every((item, i) => answer_fits(item, answer.answers[i]))
	);
}

export class Questions {
	#next = 1;
	#current?: { ask: Ask; settle: (answer: Answer) => void };
	readonly #listeners = new Set<() => void>();

	get pending(): Ask | undefined {
		return this.#current?.ask;
	}

	listen(fn: () => void): () => void {
		this.#listeners.add(fn);

		return () => void this.#listeners.delete(fn);
	}

	#changed() {
		for (const fn of this.#listeners) fn();
	}

	ask(
		spec: AskSpec | AskSpec[],
		signal: AbortSignal,
	): Promise<Answer> {
		if (signal.aborted) return Promise.resolve({ kind: 'stopped' });

		if (this.#current)
			throw new Error(
				'Another question is still waiting for an answer.',
			);

		const items = Array.isArray(spec) ? spec : [spec];
		const secret = items.find((item) => item.masked);

		if (
			secret &&
			(items.length !== 1 ||
				secret.options.length ||
				!secret.free_text)
		)
			throw new Error('Only a single text prompt can be masked.');

		return new Promise((resolve) => {
			const ask: Ask = { items, id: this.#next++ };

			const settle = (answer: Answer) => {
				signal.removeEventListener('abort', stop);

				if (this.#current?.ask !== ask) return;
				this.#current = undefined;
				resolve(answer);
				this.#changed();
			};

			const stop = () => settle({ kind: 'stopped' });
			signal.addEventListener('abort', stop);
			this.#current = { ask, settle };
			this.#changed();
		});
	}

	async ask_in_turn(
		spec: AskSpec | AskSpec[],
		signal: AbortSignal,
	): Promise<Answer> {
		while (this.#current && !signal.aborted)
			await new Promise<void>((resolve) => {
				const done = () => {
					stop();
					signal.removeEventListener('abort', done);
					resolve();
				};

				const stop = this.listen(done);
				signal.addEventListener('abort', done);
			});

		return this.ask(spec, signal);
	}

	answer(id: number, answer: Answer): boolean {
		const current = this.#current;

		if (
			current?.ask.id !== id ||
			!submission_fits(current.ask, answer)
		)
			return false;
		current.settle(answer);

		return true;
	}
}
