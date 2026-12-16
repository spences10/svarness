import type {
	ChatMessage,
	ChatModel,
	SideRecorder,
	SuggestInput,
} from '@svarness/domain';

export class Suggestion {
	text = $state('');
	#ask?: (input: SuggestInput) => Promise<string | undefined>;
	#still: () => boolean;
	#controller?: AbortController;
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
		} finally {
			if (this.#controller === controller)
				this.#controller = undefined;
		}
	}

	dismiss() {
		this.#controller?.abort();
		this.#controller = undefined;
		this.text = '';
		this.#asked_at = -1;
	}
}
