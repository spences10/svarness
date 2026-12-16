import type { WidgetSource, WidgetValue } from '@svarness/domain';

export const widget_text_bytes = 16_384;
const data_bytes = 65_536;
const ready_ms = 3000;
const truncated_note = '\n[truncated]';

export function bound_text(text: string) {
	if (Buffer.byteLength(text) <= widget_text_bytes) return text;
	const room = widget_text_bytes - Buffer.byteLength(truncated_note);

	return (
		Buffer.from(text)
			.subarray(0, room)
			.toString()
			.replace(/�+$/, '') + truncated_note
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

			if (json !== undefined && json.length <= data_bytes)
				out.data = JSON.parse(json);
		} catch {}
	}

	return out;
}

export type WidgetOptions = {
	in_reply?: boolean;
	on_change?: (widget: Widget) => void;
};

export class Widget {
	readonly id: number;
	readonly source: string;
	readonly args: Readonly<Record<string, string>>;
	readonly in_reply: boolean;
	value = $state.raw<WidgetValue>({ text: '', status: 'running' });
	updated_at = $state(Date.now());
	live = $state(true);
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
		this.#timer = setTimeout(() => this.#settle(), ready_ms);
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

		if (this.value.status !== 'running') this.#settle();
	}

	#settle() {
		clearTimeout(this.#timer);
		this.#ready.resolve();
	}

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
