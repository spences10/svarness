import type {
	ChatMessage,
	ChatModel,
	SideRecorder,
	SuggestInput,
} from '@svarness/domain';

// The prompt the user is most likely to send next, offered as ghost text in
// the composer. Asked once per exchange, and only while the caller says the
// session is waiting: a suggestion about a turn that has already been
// superseded is worse than none at all.
export class Suggestion {
	text = $state('');
	#ask?: (input: SuggestInput) => Promise<string | undefined>;
	#still: () => boolean;
	#controller?: AbortController;
	// The message count the last ask was for, so one exchange is only ever
	// asked about once.
	#asked_at = -1;
	#record?: SideRecorder;

	constructor(
		model: ChatModel,
		still: () => boolean,
		record?: SideRecorder,
	) {
		this.#ask = model.suggest?.bind(model);
		this.#still = still;
		this.#record = record;
	}

	// Asks about `messages`, when the caller says the session is waiting.
	async offer(messages: readonly ChatMessage[], waiting: boolean) {
		const ask = this.#ask;

		if (!ask || !waiting) return;
		const at = messages.length;

		if (this.#asked_at === at) return;
		this.#asked_at = at;
		this.text = '';
		const controller = (this.#controller = new AbortController());

		try {
			const text = await ask({
				messages,
				signal: controller.signal,
				record: this.#record,
			});

			if (this.#controller !== controller || !this.#still()) return;
			this.text = text ?? '';
		} catch {
			// A suggestion is a nicety. A failure leaves the composer alone.
		} finally {
			if (this.#controller === controller)
				this.#controller = undefined;
		}
	}

	// Drops the suggestion, for instance because the user is sending now.
	dismiss() {
		this.#controller?.abort();
		this.#controller = undefined;
		this.text = '';
		// The next exchange is asked about even if its message count matches
		// one asked before, as after a rewind or a session switch.
		this.#asked_at = -1;
	}
}
