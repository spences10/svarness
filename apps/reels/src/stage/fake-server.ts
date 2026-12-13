/**
 * Stands in for the terminal behind the browser twin: the page's
 * `/events` stream and its `POST /action`. Installed before the
 * client loads, so the client runs unchanged.
 */
import type { ReelSnapshot } from './types.ts';

// A reserved hash for the one sandboxed view prebuilt by build.ts.
export const demo_hash = '0'.repeat(64);

type Listener = (event: MessageEvent) => void;

/** The streams the page opens; the stage pushes through the last. */
const streams: FakeEventSource[] = [];

class FakeEventSource {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSED = 2;

	readonly url: string;
	readyState = FakeEventSource.CONNECTING;
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	#listeners = new Map<string, Listener[]>();

	constructor(url: string) {
		this.url = url;
		streams.push(this);
		queueMicrotask(() => {
			this.readyState = FakeEventSource.OPEN;
			this.onopen?.();
			flush();
		});
	}

	addEventListener(type: string, listener: Listener) {
		this.#listeners.set(type, [
			...(this.#listeners.get(type) ?? []),
			listener,
		]);
	}

	emit(type: string, data: ReelSnapshot) {
		const event = new MessageEvent(type, {
			data: JSON.stringify(data),
		});

		for (const listener of this.#listeners.get(type) ?? [])
			listener(event);
	}

	close() {
		this.readyState = FakeEventSource.CLOSED;
	}
}

let latest: ReelSnapshot | undefined;

function flush() {
	const stream = streams.at(-1);

	if (latest && stream?.readyState === FakeEventSource.OPEN)
		stream.emit('snapshot', latest);
}

/** Shows the page this state of the conversation. */
export function push(snapshot: ReelSnapshot) {
	latest = snapshot;
	flush();
}

/** An action the page sent, such as `{ action: 'send', text }`. */
export type PageAction = {
	action: string;
	text?: string;
	steer?: boolean;
};

/**
 * Replaces EventSource and fetch for the page. `on_action` hears
 * every action; anything else the page asks for is not found.
 */
export function install_fake_server(
	on_action: (action: PageAction) => void,
) {
	Object.assign(globalThis, { EventSource: FakeEventSource });

	const fake_fetch = async (
		input: RequestInfo | URL,
		init?: RequestInit,
	) => {
		const url = String(input instanceof Request ? input.url : input);

		// The real client probes the bundle before loading the frame,
		// which already includes it inline.
		if (url === `/views/${demo_hash}.js`) return new Response();

		if (new URL(url, location.href).pathname.endsWith('/action')) {
			on_action(await new Request(url, init).json());

			return new Response('{}', { status: 200 });
		}

		return new Response('Not in a reel.', { status: 404 });
	};

	Object.assign(globalThis, { fetch: fake_fetch });
}
