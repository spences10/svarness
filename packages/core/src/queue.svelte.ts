// What the user sent while a turn was running. Messages and commands wait
// for the turn to end; a steering message joins the running turn at its
// next tool step, or waits like a message if the turn has none.
import type { ImageAttachment } from './contracts';

export type QueueKind = 'message' | 'steer' | 'command';

export type QueuedItem = {
	id: number;
	text: string;
	images: ImageAttachment[];
	kind: QueueKind;
};

// A taken item, with the id of the item that followed it (none: it was
// last), so it can go back to its place.
export type TakenItem = QueuedItem & { before?: number };

export class MessageQueue {
	items = $state<QueuedItem[]>([]);
	#next = 1;

	// Undefined for empty text. With `before`, it goes in front of that
	// item; if that item has gone (sent), at the front.
	add(
		text: string,
		images: readonly ImageAttachment[] = [],
		kind: QueueKind = 'message',
		before?: number,
	): QueuedItem | undefined {
		const trimmed = text.trim();

		if (!trimmed) return undefined;

		const at =
			before === undefined
				? this.items.length
				: Math.max(
						0,
						this.items.findIndex((i) => i.id === before),
					);

		this.items.splice(at, 0, {
			id: this.#next++,
			text: trimmed,
			images: images.map((i) => ({ ...i })),
			kind,
		});

		return $state.snapshot(this.items[at]);
	}

	// Removes and returns an item; without an id, the newest one.
	take(id?: number): TakenItem | undefined {
		const at =
			id === undefined
				? this.items.length - 1
				: this.items.findIndex((i) => i.id === id);

		if (at < 0) return undefined;
		const before = this.items[at + 1]?.id;
		const item = $state.snapshot(this.items.splice(at, 1)[0]);

		return before === undefined ? item : { ...item, before };
	}

	// The oldest item, removed.
	shift(): QueuedItem | undefined {
		const item = this.items.shift();

		return item && $state.snapshot(item);
	}

	// Puts an item back at the front, e.g. after its send failed.
	put_back(item: QueuedItem) {
		this.items.unshift(item);
	}

	// The steering messages, removed, oldest first.
	take_steering(): QueuedItem[] {
		const steering = this.items.filter((i) => i.kind === 'steer');

		if (!steering.length) return [];
		this.items = this.items.filter((i) => i.kind !== 'steer');

		return $state.snapshot(steering);
	}

	// The turn ended: steering it did not take waits for the next turn.
	settle() {
		for (const item of this.items)
			if (item.kind === 'steer') item.kind = 'message';
	}
}
