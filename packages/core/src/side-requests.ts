import type {
	ChatMessage,
	ChatModel,
	RequestRecord,
	SideKind,
	SideRecorder,
	SideRequest,
	SummarizeInput,
} from '@svarness/domain';

export const name_timeout_ms = 15_000;

type SideListener = (request: SideRequest, session?: string) => void;

export class SideRequests {
	#listeners = new Set<SideListener>();
	#model: ChatModel;

	constructor(model: ChatModel) {
		this.#model = model;
	}

	on_request(listener: SideListener) {
		this.#listeners.add(listener);

		return () => void this.#listeners.delete(listener);
	}

	recorder(kind: SideKind, session?: string): SideRecorder {
		return (record: RequestRecord) => {
			for (const listener of this.#listeners)
				listener({ ...record, kind }, session);
		};
	}

	async name(
		messages: readonly ChatMessage[],
		signal: AbortSignal,
	): Promise<string | undefined> {
		return this.#model.name?.({
			messages,
			signal: AbortSignal.any([
				signal,
				AbortSignal.timeout(name_timeout_ms),
			]),
			record: this.recorder('naming'),
		});
	}

	async summarize(
		input: Omit<SummarizeInput, 'record'>,
	): Promise<{ summary: string; tokens: number }> {
		if (!this.#model.summarize)
			throw new Error('This model cannot compact the conversation.');

		return this.#model.summarize({
			...input,
			record: this.recorder('compaction'),
		});
	}

	get can_name(): boolean {
		return !!this.#model.name;
	}
}
