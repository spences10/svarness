import type {
	ChatMessage,
	ChatModel,
	RequestRecord,
	SideKind,
	SideRecorder,
	SideRequest,
} from './contracts.ts';
import type { SummarizeInput } from './compaction.ts';

// A name that takes longer than this is not worth waiting for.
export const name_timeout_ms = 15_000;

// Requests made beside the conversation: they are not a turn, so they never
// land in a reply's telemetry (and so not in its usage line or the context
// meter). Each reports itself here as it finishes, tagged with what it was
// for, and whoever stores usage listens. A new kind of side request is a new
// `SideKind` and a call through this class.
export class SideRequests {
	#listeners = new Set<(request: SideRequest) => void>();
	#model: ChatModel;

	constructor(model: ChatModel) {
		this.#model = model;
	}

	// Called with every side request as it finishes, failed ones included.
	// Returns the way to stop listening.
	on_request(listener: (request: SideRequest) => void) {
		this.#listeners.add(listener);

		return () => void this.#listeners.delete(listener);
	}

	// What a model call is handed to report its request as `kind`.
	recorder(kind: SideKind): SideRecorder {
		return (record: RequestRecord) => {
			for (const listener of this.#listeners)
				listener({ ...record, kind });
		};
	}

	// A name for the session from its first exchange, or undefined when the
	// model offers none. Throws when the request fails.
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

	// A summary of the messages for a compaction, recorded as one. Throws
	// when the model cannot summarise or the request fails.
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
