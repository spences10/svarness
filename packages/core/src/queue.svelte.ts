// What the user sent while a turn was running. Messages and commands wait
// for the turn to end; a steering message joins the running turn at its
// next tool step, or waits like a message if the turn has none.
import type { CommandRun, ImageAttachment } from './contracts.ts';

export type QueueKind = 'message' | 'steer' | 'command';

// How queued messages are delivered: one per turn or step, or every one
// waiting joined into a single message.
export type QueueMode = 'one-at-a-time' | 'all';

export type QueueModes = {
	steering: QueueMode;
	follow_up: QueueMode;
};

export type QueuedItem = {
	id: number;
	text: string;
	images: ImageAttachment[];
	kind: QueueKind;
	// Only set for a delivery from the mailbox, not a user edit.
	team?: boolean;
	// A teammate's command history, shown beside the text, not in it.
	commands?: CommandRun[];
};

// A taken item, with the id of the item that followed it (none: it was
// last), so it can go back to its place.
export type TakenItem = QueuedItem & { before?: number };

// Steering joins every message waiting; follow-ups go one per turn.
export const default_queue_modes: QueueModes = {
	steering: 'all',
	follow_up: 'one-at-a-time',
};

export class MessageQueue {
	items = $state<QueuedItem[]>([]);
	// Read each time a message goes out, so it can follow a setting.
	#modes: () => QueueModes;

	constructor(modes: () => QueueModes = () => default_queue_modes) {
		this.#modes = modes;
	}
	#next = 1;

	// Undefined for empty text. With `before`, it goes in front of that
	// item; if that item has gone (sent), at the front.
	add(
		text: string,
		images: readonly ImageAttachment[] = [],
		kind: QueueKind = 'message',
		before?: number,
		mail?: { commands?: readonly CommandRun[] },
	): QueuedItem | undefined {
		const commands = mail?.commands;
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
			...(mail && { team: true }),
			...(commands?.length && {
				commands: commands.map((c) => ({ ...c })),
			}),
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

	// The oldest item, removed. In follow-up mode `all`, a message also
	// takes the messages right behind it, up to the next command.
	shift(): QueuedItem[] {
		const first = this.items[0];

		if (!first) return [];
		let count = 1;

		if (this.#modes().follow_up === 'all' && first.kind === 'message')
			while (this.items[count]?.kind === 'message') count++;

		return $state.snapshot(this.items.splice(0, count));
	}

	// Puts items back at the front, in order, e.g. after their send failed.
	put_back(items: readonly QueuedItem[]) {
		this.items.unshift(...items);
	}

	// The steering messages, removed, oldest first; in steering mode
	// one-at-a-time, only the oldest.
	take_steering(): QueuedItem[] {
		const first = this.items.findIndex((i) => i.kind === 'steer');

		if (first < 0) return [];

		if (this.#modes().steering !== 'all')
			return $state.snapshot(this.items.splice(first, 1));
		const steering = this.items.filter((i) => i.kind === 'steer');
		this.items = this.items.filter((i) => i.kind !== 'steer');

		return $state.snapshot(steering);
	}

	// The turn ended: steering it did not take waits for the next turn.
	settle() {
		for (const item of this.items)
			if (item.kind === 'steer') item.kind = 'message';
	}
}
