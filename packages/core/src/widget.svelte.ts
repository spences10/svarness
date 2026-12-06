import type { WidgetSource, WidgetValue } from './contracts';

export const WIDGET_TEXT_BYTES = 16_384;
const DATA_BYTES = 65_536;
const READY_MS = 3000;
const TRUNCATED = '\n[truncated]';

// Bounds the text the model reads, cutting at a character boundary.
export function bound_text(text: string) {
	if (Buffer.byteLength(text) <= WIDGET_TEXT_BYTES) return text;
	const room = WIDGET_TEXT_BYTES - Buffer.byteLength(TRUNCATED);
	return (
		Buffer.from(text)
			.subarray(0, room)
			.toString()
			.replace(/�+$/, '') + TRUNCATED
	);
}

function bounded_value(value: WidgetValue): WidgetValue {
	const status =
		value.status === 'error' || value.status === 'running'
			? value.status
			: 'ok';
	const out: WidgetValue = {
		text: bound_text(String(value.text ?? '')),
		status,
	};
	if (value.data !== undefined) {
		try {
			const json = JSON.stringify(value.data);
			if (json !== undefined && json.length <= DATA_BYTES)
				out.data = JSON.parse(json);
		} catch {
			/* data that is not JSON is dropped */
		}
	}
	return out;
}

export type WidgetOptions = {
	// True when a reply pinned it (it shows inside that reply).
	in_reply?: boolean;
	// Called after every value change and when the widget stops.
	on_change?: (widget: Widget) => void;
};

// A live value: runs a source until stopped and keeps the latest value it
// emitted. Reading `value`, `updated_at` and `live` is reactive.
export class Widget {
	readonly id: number;
	readonly source: string;
	readonly args: Readonly<Record<string, string>>;
	readonly in_reply: boolean;
	value = $state.raw<WidgetValue>({ text: '', status: 'running' });
	updated_at = $state(Date.now());
	live = $state(true);
	// Shown in the pinned area instead of inside a reply.
	pinned = $state(false);

	#abort = new AbortController();
	#on_change?: (widget: Widget) => void;
	#ready = Promise.withResolvers<void>();
	#timer?: ReturnType<typeof setTimeout>;

	constructor(
		id: number,
		source: WidgetSource,
		args: Record<string, string>,
		{ in_reply = false, on_change }: WidgetOptions = {},
	) {
		this.id = id;
		this.source = source.name;
		this.args = { ...args };
		this.in_reply = in_reply;
		this.#on_change = on_change;
		this.#timer = setTimeout(() => this.#settle(), READY_MS);
		this.#timer.unref?.();
		const { signal } = this.#abort;
		const fail = () =>
			this.#emit({ text: 'Widget source failed.', status: 'error' });
		try {
			Promise.resolve(
				source.start(
					{ ...args },
					(value) => this.#emit(value),
					signal,
				),
			).catch(() => !signal.aborted && fail());
		} catch {
			fail();
		}
	}

	#emit(value: WidgetValue) {
		if (!this.live) return;
		this.value = bounded_value(value);
		this.updated_at = Date.now();
		this.#on_change?.(this);
		// The first settled value is what a caller waiting on `ready` reads.
		if (this.value.status !== 'running') this.#settle();
	}

	#settle() {
		clearTimeout(this.#timer);
		this.#ready.resolve();
	}

	// Resolves once the first non-running value arrives, or after a short wait.
	ready() {
		return this.#ready.promise;
	}

	stop() {
		if (!this.live) return;
		this.live = false;
		this.#abort.abort();
		this.#settle();
		this.#on_change?.(this);
	}
}
