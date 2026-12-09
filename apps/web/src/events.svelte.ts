// The page's server-sent events: each client gets a snapshot, then only
// the messages that changed, at most once per throttle_ms.
import { untrack } from 'svelte';
import type { WireState } from './state.svelte.ts';

const throttle_ms = 50;
const keepalive_ms = 15_000;

type EventClient = {
	controller: ReadableStreamDefaultController<Uint8Array>;
	// The messages and scalars the client has, as JSON.
	sent: string[];
	scalars: string;
};

const text_encoder = new TextEncoder();

const serialize = (state: WireState) => ({
	messages: state.messages.map((m) => JSON.stringify(m)),
	scalars: JSON.stringify(state.scalars),
});

const snapshot_data = (messages: string[], scalars: string) =>
	`{"messages":[${messages.join(',')}],${scalars.slice(1)}`;

// What a client needs to catch up: a snapshot when messages were
// dropped, else the changed messages. Undefined when it is up to date.
function frame_for(
	client: EventClient,
	messages: string[],
	scalars: string,
): { event: string; data: string } | undefined {
	if (messages.length < client.sent.length)
		return {
			event: 'snapshot',
			data: snapshot_data(messages, scalars),
		};

	const changed: string[] = [];

	messages.forEach((message, index) => {
		if (client.sent[index] !== message)
			changed.push(`{"index":${index},"message":${message}}`);
	});

	if (!changed.length && client.scalars === scalars) return undefined;

	return {
		event: 'update',
		data: `{"count":${messages.length},"changes":[${changed.join(',')}],"state":${scalars}}`,
	};
}

// The clients of /events, and the watch that pushes the state to them.
export class EventStreams {
	readonly #read_state: () => WireState;
	readonly #clients = new Set<EventClient>();
	#stop_watching?: () => void;
	#keepalive?: ReturnType<typeof setInterval>;
	#timer?: ReturnType<typeof setTimeout>;
	#last_flush = 0;
	#latest?: WireState;
	#stopped = false;

	constructor(read_state: () => WireState) {
		this.#read_state = read_state;
	}

	// The stream for one page; it ends when the request is aborted.
	open(req: Request) {
		let client: EventClient;

		const stream = new ReadableStream<Uint8Array>({
			start: (controller) => {
				const { messages, scalars } = serialize(
					untrack(this.#read_state),
				);

				client = { controller, sent: messages, scalars };
				this.#clients.add(client);
				this.#emit(
					client,
					'snapshot',
					snapshot_data(messages, scalars),
				);

				if (!this.#stop_watching) this.#start_watching();
			},
			cancel: () => this.#drop(client),
		});

		req.signal.addEventListener('abort', () => this.#drop(client));

		return stream;
	}

	// Closes every stream and stops watching the state.
	stop() {
		this.#stopped = true;

		for (const client of this.#clients) this.#drop(client);
		this.#stop_idle();
	}

	#emit(client: EventClient, event: string, data: string) {
		try {
			client.controller.enqueue(
				text_encoder.encode(`event: ${event}\ndata: ${data}\n\n`),
			);
		} catch {
			this.#drop(client);
		}
	}

	#flush(state: WireState) {
		const { messages, scalars } = serialize(state);

		for (const client of this.#clients) {
			const frame = frame_for(client, messages, scalars);

			if (!frame) continue;
			this.#emit(client, frame.event, frame.data);
			client.sent = messages;
			client.scalars = scalars;
		}
	}

	// At most one send per throttle_ms; the newest state wins.
	#schedule(state: WireState) {
		this.#latest = state;

		if (this.#timer || this.#stopped) return;

		const wait = Math.max(
			0,
			this.#last_flush + throttle_ms - Date.now(),
		);

		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			this.#last_flush = Date.now();

			if (this.#latest) this.#flush(this.#latest);
		}, wait);
	}

	#start_watching() {
		this.#stop_watching = $effect.root(() => {
			$effect(() => {
				const state = this.#read_state();
				untrack(() => this.#schedule(state));
			});
		});

		this.#keepalive = setInterval(() => {
			for (const client of this.#clients) {
				try {
					client.controller.enqueue(
						text_encoder.encode(': ping\n\n'),
					);
				} catch {
					this.#drop(client);
				}
			}
		}, keepalive_ms);
		this.#keepalive.unref?.();
	}

	#stop_idle() {
		this.#stop_watching?.();
		this.#stop_watching = undefined;
		clearInterval(this.#keepalive);
		this.#keepalive = undefined;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#latest = undefined;
	}

	#drop(client: EventClient) {
		if (!this.#clients.delete(client)) return;

		try {
			client.controller.close();
		} catch {
			/* already closed */
		}

		if (!this.#clients.size) this.#stop_idle();
	}
}
