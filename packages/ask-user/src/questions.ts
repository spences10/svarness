// The question the model has put to the user, and the one answer it waits
// for. Both screens read `pending` and answer it; whichever answers first
// wins, and the other sees it clear.

export type AskOption = { label: string; description?: string };

// A question as the model wrote it, or as the app asks one (project trust).
export type AskSpec = {
	question: string;
	options: AskOption[];
	// Several options may be picked.
	multiple: boolean;
	// The user may type an answer instead of, or as well as, picking.
	free_text: boolean;
	// What dismissing it means, for the page's hint. The model's questions
	// leave it out: the model carries on without an answer.
	dismissed?: string;
};

// A question waiting for an answer. `id` tells a late answer from the
// answer to the current one.
export type Ask = AskSpec & { id: number };

export type Answer =
	| { kind: 'answered'; picked: readonly string[]; text?: string }
	// Esc: the user chose to talk instead.
	| { kind: 'dismissed' }
	// The turn was stopped before anyone answered.
	| { kind: 'stopped' };

// The longest typed answer.
export const max_text = 2000;

// Whether `answer` fits `ask`: picked labels are options, one for a single
// choice, and something was chosen or typed.
export function answer_fits(ask: AskSpec, answer: Answer): boolean {
	if (answer.kind !== 'answered') return answer.kind === 'dismissed';
	const { picked, text } = answer;

	if (
		!picked.every((label) =>
			ask.options.some((o) => o.label === label),
		) ||
		new Set(picked).size !== picked.length ||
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

export class Questions {
	#next = 1;
	#current?: { ask: Ask; settle: (answer: Answer) => void };
	readonly #listeners = new Set<() => void>();

	// The question waiting for an answer, if any.
	get pending(): Ask | undefined {
		return this.#current?.ask;
	}

	// Calls `fn` whenever `pending` changes. Returns how to stop.
	listen(fn: () => void): () => void {
		this.#listeners.add(fn);

		return () => void this.#listeners.delete(fn);
	}

	#changed() {
		for (const fn of this.#listeners) fn();
	}

	// Puts the question to the user and waits. A stopped turn ends the wait.
	ask(spec: AskSpec, signal: AbortSignal): Promise<Answer> {
		if (signal.aborted) return Promise.resolve({ kind: 'stopped' });

		if (this.#current)
			throw new Error(
				'Another question is still waiting for an answer.',
			);

		return new Promise((resolve) => {
			const ask: Ask = { ...spec, id: this.#next++ };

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

	// Like `ask`, but waits its turn: while another question is waiting it
	// asks nothing, then asks once that one is answered. Several callers are
	// served in the order they came.
	async ask_in_turn(
		spec: AskSpec,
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

	// Answers the question `id`. False when it is not the one waiting or the
	// answer does not fit it; nothing changes then.
	answer(id: number, answer: Answer): boolean {
		const current = this.#current;

		if (current?.ask.id !== id || !answer_fits(current.ask, answer))
			return false;
		current.settle(answer);

		return true;
	}
}
